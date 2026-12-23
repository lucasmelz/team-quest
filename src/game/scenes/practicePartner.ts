import { STEPS_PER_SECOND } from "../../sim/simulation";
import type { HeroClass, HeroInput } from "../../sim/state";
import type { GearList } from "../characters/gear";

/** Something to look at next to every item the player starts with. */
export const partnerGear: Record<HeroClass, GearList> = {
	knight: {
		armour: "gold",
		helmet: "plate",
		legs: "gold",
		feet: "gold",
		weapon: "sword",
		shield: "spartan",
	},
	archer: {
		armour: "legion",
		helmet: "legion",
		legs: "shorts",
		feet: "boot",
		weapon: "bow",
		shield: null,
	},
};

const SIDES = [
	{ moveX: 1, moveY: 0 },
	{ moveX: 0, moveY: 1 },
	{ moveX: -1, moveY: 0 },
	{ moveX: 0, moveY: -1 },
] as const;

/** Walks round a square, one side a second, and attacks once a round. */
export const partnerInput = (step: number): HeroInput => {
	const { moveX, moveY } =
		SIDES[Math.floor(step / STEPS_PER_SECOND) % SIDES.length] ?? SIDES[0];
	return {
		moveX,
		moveY,
		aim: Math.atan2(moveY, moveX),
		buttons: { attack: step % (SIDES.length * STEPS_PER_SECOND) === 0 },
	};
};
