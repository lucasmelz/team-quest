import { STEPS_PER_SECOND, attackSteps } from "../../sim/simulation";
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
	/** How much of an attack is done, from 0 to 1. */
	progress: number;
};

/** Legs can walk while the rest of the character attacks. */
export type Pose = { upper: Motion; legs: Motion };

/** One image to draw. `name` is the animation that the frame belongs to. */
export type LayerFrame = { name: string; texture: string; frame: number };

const ATTACKS: Record<HeroClass, Action> = { knight: "slash", archer: "shoot" };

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

/** `seconds` is how long the Hero has been walking or standing this way. */
export const poseOf = (hero: HeroState, seconds: number): Pose => {
	const loop: Motion = {
		action: hero.moving ? "walk" : "idle",
		facing: facingOf(hero.aim),
		seconds,
		progress: 0,
	};
	if (!hero.attack) return { upper: loop, legs: loop };

	const attack: Motion = {
		action: ATTACKS[hero.heroClass],
		facing: facingOf(
			hero.attack.aim,
			// An Archer turns sideways for every diagonal shot.
			degrees(hero.heroClass === "archer" ? 67.5 : 45),
		),
		seconds: hero.attack.elapsed / STEPS_PER_SECOND,
		progress: hero.attack.elapsed / attackSteps(hero.heroClass),
	};
	return { upper: attack, legs: hero.moving ? loop : attack };
};

const LEG_LAYERS: readonly Layer[] = ["body-legs", "legs", "feet"];

const frameOf = (
	{ action, facing, seconds, progress }: Motion,
	layer: Layer,
	item: string,
): LayerFrame | undefined => {
	const animation =
		findAnimation(layer, item, action, facing) ??
		// The head, beard and helmets have no sheets for shooting yet.
		findAnimation(layer, item, "idle", facing);
	if (!animation) return undefined;

	const { name, sheet, frames, loopRate } = animation;
	const index =
		loopRate === null
			? Math.min(Math.floor(progress * frames.length), frames.length - 1)
			: Math.floor(seconds * loopRate) % frames.length;
	return { name, texture: sheet.key, frame: frames[index] ?? 0 };
};

/** The images that make up a character, from the back to the front. */
export const layerFrames = (pose: Pose, gear: GearList): LayerFrame[] => {
	const weapon = ["weapon", gear.weapon] as const;
	const hasBow = gear.weapon === "bow";
	// A bow hangs on the back, except when it is drawn towards the viewer.
	const bowInFront =
		pose.upper.action === "shoot" && pose.upper.facing === "down";
	const layers: (readonly [Layer, string | null])[] = [
		["body-legs", "male"],
		["body-torso", "male"],
		["legs", gear.legs],
		["feet", gear.feet],
		["armour", gear.armour],
		["head", "human"],
		["beard", "brown"],
		["helmet", gear.helmet],
		["shield", gear.shield],
	];
	if (hasBow && !bowInFront) layers.unshift(weapon);
	else layers.push(weapon);
	if (hasBow) layers.push(["arrow", "wooden"]);

	return layers.flatMap(([layer, item]) => {
		if (item === null) return [];
		const motion = LEG_LAYERS.includes(layer) ? pose.legs : pose.upper;
		return frameOf(motion, layer, item) ?? [];
	});
};
