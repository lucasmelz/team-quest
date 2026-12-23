import {
	type MatchMap,
	type MatchSetup,
	STEPS_PER_SECOND,
} from "../../sim/simulation";
import type { HeroClass, HeroInput, HeroInputs, MatchState } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import type { GearList } from "../characters/gear";

type PracticeEnemy = {
	heroClass: HeroClass;
	gear: GearList;
	/**
	 * Where it stands, measured from the player's spawn. With more than one
	 * place, it walks to the next one every `SECONDS_PER_POST`.
	 */
	posts: readonly Point[];
	/** Attacks all the time near its post, in the direction it faces. */
	attacks: boolean;
};

const SECONDS_PER_POST = 2;

/**
 * All on the lane near the player's base, and far from their own, where they
 * would heal faster than you hit.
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
		posts: [{ x: 420, y: 60 }],
		attacks: false,
	},
	// Shoots towards your base, along the middle of the lane.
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
		posts: [{ x: 744, y: 112 }],
		attacks: true,
	},
	// Walks back and forth, swinging.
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
			{ x: 384, y: 176 },
			{ x: 524, y: 176 },
		],
		attacks: true,
	},
};

const LEFT = Math.PI;

export const enemyGear = (id: number) => enemies[id]?.gear;

const postOf = (
	{ posts }: PracticeEnemy,
	teams: MatchMap["teams"],
	step: number,
): Point => {
	const index = Math.floor(step / STEPS_PER_SECOND / SECONDS_PER_POST);
	const post = posts[index % posts.length];
	const from = teams.blue.spawns[0];
	return { x: (from?.x ?? 0) + (post?.x ?? 0), y: (from?.y ?? 0) + (post?.y ?? 0) };
};

/** The enemies at their posts, for the start of a match. */
export const placeEnemies = (teams: MatchMap["teams"]): MatchSetup["heroes"] =>
	Object.entries(enemies).map(([id, enemy]) => ({
		id: Number(id),
		heroClass: enemy.heroClass,
		team: "red",
		...postOf(enemy, teams, 0),
	}));

/** Closer than this to its post, an enemy has arrived. */
const ARRIVED = 5;
/** Further than this from its post, it hurries back instead of attacking. */
const NEAR = 160;

const towards = (distance: number) =>
	Math.abs(distance) < ARRIVED ? 0 : distance > 0 ? 1 : -1;

/**
 * What the enemies do next. They follow a fixed routine and know nothing about
 * the player. After a respawn they walk straight back to their posts, which the
 * open lane leaves room for.
 */
export const enemyInputs = (
	state: MatchState,
	teams: MatchMap["teams"],
): HeroInputs => {
	const inputs: Record<number, HeroInput> = {};
	for (const { id, x, y } of state.heroes) {
		const enemy = enemies[id];
		if (!enemy) continue;
		const post = postOf(enemy, teams, state.step);
		const moveX = towards(post.x - x);
		const moveY = towards(post.y - y);
		const walking = moveX !== 0 || moveY !== 0;
		inputs[id] = {
			moveX,
			moveY,
			aim: walking ? Math.atan2(moveY, moveX) : LEFT,
			buttons: {
				attack: enemy.attacks && Math.hypot(post.x - x, post.y - y) < NEAR,
			},
		};
	}
	return inputs;
};
