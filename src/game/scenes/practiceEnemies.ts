import { type MatchSetup, STEPS_PER_SECOND } from "../../sim/simulation";
import type { HeroClass, HeroInput, HeroInputs, MatchState } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import type { GearList } from "../characters/gear";

type PracticeEnemy = {
	heroClass: HeroClass;
	gear: GearList;
	/**
	 * Where it stands on the map. With more than one place, it walks to the next
	 * one every `SECONDS_PER_POST`.
	 */
	posts: readonly Point[];
	/** Attacks all the time near its post, in the direction it faces. */
	attacks: boolean;
	/** Uses Charge whenever it can, on its way between two posts. */
	charges?: boolean;
};

const SECONDS_PER_POST = 2;

/**
 * All where the southern side path leaves the player's base. Minions on the lane
 * don't see them there, so the waves still meet in the middle.
 */
const enemies: Readonly<Record<number, PracticeEnemy>> = {
	// Stands still and takes it.
	101: {
		heroClass: "knight",
		gear: {
			armour: "gold",
			helmet: "plate",
			legs: "gold",
			feet: "gold",
			weapon: "sword",
			shield: "spartan",
		},
		posts: [{ x: 440, y: 1040 }],
		attacks: false,
	},
	// Shoots towards your base, along the side path.
	102: {
		heroClass: "archer",
		gear: {
			armour: "legion",
			helmet: "legion",
			legs: "shorts",
			feet: "boot",
			weapon: "bow",
			shield: null,
		},
		posts: [{ x: 760, y: 1100 }],
		attacks: true,
	},
	// Walks back and forth, swinging, and charges at whoever is in the way.
	103: {
		heroClass: "knight",
		gear: {
			armour: "bronze",
			helmet: "bronze",
			legs: "bronze",
			feet: "bronze",
			weapon: "mace",
			shield: "wooden",
		},
		posts: [
			{ x: 320, y: 970 },
			{ x: 450, y: 970 },
		],
		attacks: true,
		charges: true,
	},
};

const LEFT = Math.PI;

export const enemyGear = (id: number) => enemies[id]?.gear;

const postOf = ({ posts }: PracticeEnemy, step: number): Point => {
	const index = Math.floor(step / STEPS_PER_SECOND / SECONDS_PER_POST);
	return posts[index % posts.length] ?? { x: 0, y: 0 };
};

/** The enemies at their posts, for the start of a match. */
export const placeEnemies = (): MatchSetup["heroes"] =>
	Object.entries(enemies).map(([id, enemy]) => ({
		id: Number(id),
		heroClass: enemy.heroClass,
		team: "red",
		...postOf(enemy, 0),
	}));

/** Closer than this to its post, an enemy has arrived. */
const ARRIVED = 5;
/** Further than this from its post, it hurries back instead of attacking. */
const NEAR = 160;

/**
 * The way from the Red base to the posts, along the southern side path. On the
 * lane, the Blue Tower would shoot them. They pass below their Core and leave
 * the base by `down`. After that each part of the way has a height, as far as
 * an `x`.
 */
const WAY = {
	belowCore: 740,
	down: { x: 2760, y: 1100 },
	along: [
		{ y: 1100, untilX: 2560 },
		{ y: 1136, untilX: 1880 },
		{ y: 1104, untilX: 1320 },
		{ y: 1136, untilX: 900 },
	],
};

/** The next place on the way to a post. */
const nextPlace = ({ x, y }: Point, post: Point): Point => {
	const { belowCore, down, along } = WAY;
	if (x > down.x - ARRIVED && y < down.y - ARRIVED) {
		if (y < belowCore) return { x, y: belowCore + ARRIVED };
		return Math.abs(x - down.x) < ARRIVED ? down : { x: down.x, y };
	}
	const part = along.find(({ untilX }) => x > untilX);
	return part ? { x: post.x, y: part.y } : post;
};

const towards = (distance: number) =>
	Math.abs(distance) < ARRIVED ? 0 : distance > 0 ? 1 : -1;

/**
 * What the enemies do next. They follow a fixed routine and know nothing about
 * the player. After a respawn they walk back to their posts.
 */
export const enemyInputs = (state: MatchState): HeroInputs => {
	const inputs: Record<number, HeroInput> = {};
	for (const { id, x, y } of state.heroes) {
		const enemy = enemies[id];
		if (!enemy) continue;
		const post = postOf(enemy, state.step);
		const place = nextPlace({ x, y }, post);
		const moveX = towards(place.x - x);
		const moveY = towards(place.y - y);
		const walking = moveX !== 0 || moveY !== 0;
		const isNear = Math.hypot(post.x - x, post.y - y) < NEAR;
		inputs[id] = {
			moveX,
			moveY,
			aim: walking ? Math.atan2(moveY, moveX) : LEFT,
			buttons: {
				attack: enemy.attacks && isNear,
				q: enemy.charges === true && walking && isNear,
				e: false,
			},
		};
	}
	return inputs;
};
