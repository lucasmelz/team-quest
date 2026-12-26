import {
	GEAR_SLOTS,
	type BuyProblem,
	buyProblem,
	nextPrice,
} from "../../sim/gear";
import type { GearSlot, HeroState } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";

/** What the HUD says about gear, on a computer and on a phone. */

export const gearNames: Record<GearSlot, string> = {
	weapon: "Weapon",
	armour: "Armour",
	boots: "Boots",
};

/** How long the reason stays when nothing was bought, in ms. */
export const PROBLEM_MS = 2500;

/** The next tier of a slot. */
export type GearOffer = {
	/** Null after the last tier. */
	price: number | null;
	/** How much more gold the Hero needs for it. */
	missing: number;
	/** Whether the Hero can buy it right now. */
	canBuy: boolean;
};

export const gearOffer = (
	hero: HeroState,
	slot: GearSlot,
	base: Rect,
): GearOffer => {
	const price = nextPrice(hero, slot);
	return {
		price,
		missing: Math.max(0, (price ?? 0) - hero.gold),
		canBuy: buyProblem(hero, slot, base) === null,
	};
};

/** Why the Hero can't buy the next tier. */
export const explainProblem = (
	problem: BuyProblem,
	hero: HeroState,
	slot: GearSlot,
) => {
	switch (problem) {
		case "dead":
			return "You can't buy while you are dead";
		case "complete":
			return `You have the best ${gearNames[slot].toLowerCase()}`;
		case "away":
			return "You can only buy in your base";
		case "gold":
			return `You need ${(nextPrice(hero, slot) ?? 0) - hero.gold} more gold`;
	}
};

/**
 * Whether there is something to buy: `here`, or only in the `base`. It is null
 * without enough gold, and while the Hero is dead.
 */
export const whereToBuy = (
	hero: HeroState,
	base: Rect,
): "here" | "base" | null => {
	const problems = GEAR_SLOTS.map((slot) => buyProblem(hero, slot, base));
	if (problems.includes(null)) return "here";
	const isEnough = GEAR_SLOTS.some(
		(slot) => hero.gold >= (nextPrice(hero, slot) ?? Infinity),
	);
	return isEnough && problems.includes("away") ? "base" : null;
};
