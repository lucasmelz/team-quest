import { dashSteps } from "../../sim/abilities";
import { HIT_STEPS, STEPS_PER_SECOND, attackSteps } from "../../sim/simulation";
import type { HeroClass, HeroState } from "../../sim/state";
import {
	type Action,
	type Facing,
	type Layer,
	findAnimation,
} from "./animations";
import type { GearList } from "./gear";

/** What some layers of a character are doing. */
export type Motion = {
	action: Action;
	facing: Facing;
	/** How long it has been going on. */
	seconds: number;
	/** Which frame to show, or null to loop through them all. */
	frame: number | null;
};

/** Legs can walk while the rest of the character attacks. */
export type Pose = { upper: Motion; legs: Motion };

/** One image to draw. `name` is the animation that the frame belongs to. */
export type LayerFrame = { name: string; texture: string; frame: number };

/**
 * The frames of each attack, before and after its hit or shot. Each frame gets
 * an equal share of its half, so a repeated one shows for longer.
 */
const ATTACKS: Record<
	HeroClass,
	{ action: Action; before: readonly number[]; after: readonly number[] }
> = {
	// The weapon strikes in frame 4, and is lowered again in frame 0.
	knight: { action: "slash", before: [0, 1, 2, 3], after: [4, 5, 5, 0, 0, 0] },
	// The arrow is gone from frame 9, and a new one is ready in frame 12.
	archer: {
		action: "shoot",
		before: [0, 1, 2, 3, 4, 5, 6, 7, 8],
		after: [9, 10, 11, 12],
	},
	// The arms open to let the bolt go in frame 4, and are down again in frame 0.
	mage: {
		action: "spellcast",
		before: [0, 1, 2, 3],
		after: [4, 5, 5, 6, 0, 0],
	},
};

/** Who is under the gear, by the names of the art. */
const BODIES: Record<
	HeroClass,
	{ body: string; head: string; beard: string | null; hair: string | null }
> = {
	knight: { body: "male", head: "human", beard: "brown", hair: null },
	archer: { body: "male", head: "human", beard: "brown", hair: null },
	mage: { body: "female", head: "female", beard: null, hair: "blonde" },
};

/** How fast a dying Hero falls, in frames a second, and where it lies still. */
const FALL_RATE = 10;
const LAST_FALL_FRAME = 5;

const degrees = (value: number) => (value * Math.PI) / 180;

/**
 * The nearest of four facings. `sideArc` is how far above or below the
 * horizontal an angle still counts as left or right.
 */
export const facingOf = (angle: number, sideArc = degrees(45)): Facing => {
	const x = Math.cos(angle);
	if (Math.abs(x) > Math.cos(sideArc)) return x > 0 ? "right" : "left";
	return Math.sin(angle) > 0 ? "down" : "up";
};

const attackFrame = (heroClass: HeroClass, elapsed: number) => {
	const { before, after } = ATTACKS[heroClass];
	const share = (frames: readonly number[], done: number) =>
		frames[Math.min(Math.floor(done * frames.length), frames.length - 1)] ?? 0;
	return elapsed < HIT_STEPS
		? share(before, elapsed / HIT_STEPS)
		: share(
				after,
				(elapsed - HIT_STEPS) / (attackSteps(heroClass) - HIT_STEPS),
			);
};

/** How far a rolling Hero has turned. A Roll is one full turn, head first. */
export const rollAngle = ({ dash }: Pick<HeroState, "dash">) => {
	if (dash?.ability !== "roll") return 0;
	// There is no dash any more after the last step, so it is done one earlier.
	const done = Math.min(dash.elapsed / (dashSteps("roll") - 1), 1);
	return done * Math.PI * 2 * (Math.cos(dash.angle) < 0 ? -1 : 1);
};

/** `seconds` is how long the Hero has been walking or standing this way. */
export const poseOf = (hero: HeroState, seconds: number): Pose => {
	if (hero.death) {
		const falling = hero.death.elapsed / STEPS_PER_SECOND;
		const fall: Motion = {
			action: "hurt",
			facing: "down",
			seconds: falling,
			frame: Math.min(Math.floor(falling * FALL_RATE), LAST_FALL_FRAME),
		};
		return { upper: fall, legs: fall };
	}

	const loop: Motion = {
		action: hero.moving ? "walk" : "idle",
		facing: facingOf(hero.aim),
		seconds,
		frame: null,
	};
	if (!hero.attack) return { upper: loop, legs: loop };

	const attack: Motion = {
		action: ATTACKS[hero.heroClass].action,
		facing: facingOf(
			hero.attack.aim,
			// An Archer turns sideways for every diagonal shot.
			degrees(hero.heroClass === "archer" ? 67.5 : 45),
		),
		seconds: hero.attack.elapsed / STEPS_PER_SECOND,
		frame: attackFrame(hero.heroClass, hero.attack.elapsed),
	};
	return { upper: attack, legs: hero.moving ? loop : attack };
};

const LEG_LAYERS: readonly Layer[] = ["body-legs", "legs", "feet"];

const frameOf = (
	{ action, facing, seconds, frame }: Motion,
	layer: Layer,
	item: string,
): LayerFrame | undefined => {
	// Most weapons and all shields have no art for a fall, so the dead drop them.
	const animation = findAnimation(layer, item, action, facing);
	if (!animation) return undefined;

	const { name, sheet, frames, loopRate } = animation;
	const index = frame ?? Math.floor(seconds * loopRate) % frames.length;
	return { name, texture: sheet.key, frame: frames[index] ?? 0 };
};

/** The images that make up a character, from the back to the front. */
export const layerFrames = (
	pose: Pose,
	gear: GearList,
	{ heroClass, team }: Pick<HeroState, "heroClass" | "team">,
): LayerFrame[] => {
	const { body, head, beard, hair } = BODIES[heroClass];
	const weapon = ["weapon", gear.weapon] as const;
	const legs = ["legs", gear.legs] as const;
	const feet = ["feet", gear.feet] as const;
	// A robe hangs over the boots.
	const hasRobe = heroClass === "mage";
	const hasBow = gear.weapon === "bow";
	// A bow hangs on the back, except when it is drawn towards the viewer.
	const bowInFront =
		pose.upper.action === "shoot" && pose.upper.facing === "down";
	const layers: (readonly [Layer, string | null])[] = [
		["body-legs", body],
		["body-torso", body],
		...(hasRobe ? [feet, legs] : [legs, feet]),
		["armour", gear.armour],
		["cape", team],
		["head", head],
		["beard", beard],
		["hair", hair],
		["helmet", gear.helmet],
		["shield", gear.shield],
	];
	if (hasBow && !bowInFront) layers.unshift(weapon);
	else layers.push(weapon);
	if (hasBow) layers.push(["arrow", "wooden"]);
	layers.unshift(["cape-behind", team], ["weapon-behind", gear.weapon]);

	return layers.flatMap(([layer, item]) => {
		if (item === null) return [];
		const motion = LEG_LAYERS.includes(layer) ? pose.legs : pose.upper;
		return frameOf(motion, layer, item) ?? [];
	});
};
