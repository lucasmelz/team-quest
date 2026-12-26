import { type BuyProblem, buyProblem, nextPrice } from "../../sim/gear";
import type { GearSlot, HeroState } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";
import { explainProblem, gearNames } from "../match/gearTexts";
import type { GearProblem } from "../phoneLink";

/**
 * How long a purchase may take to show, in ms. For a Guest, it first has to go
 * to the Host and back. If it takes longer, the player may try again.
 */
export const ANSWER_WITHIN = 3000;

type Order = { tier: number; price: number; until: number };

/**
 * What the player has bought and the match doesn't show yet. An order only names
 * a slot, so a second one would buy the tier after that, which the player hasn't
 * seen. So there is only one at a time for each slot.
 */
export class GearOrders {
	private readonly orders = new Map<GearSlot, Order>();
	private readonly now: () => number;

	constructor(now: () => number = () => performance.now()) {
		this.now = now;
	}

	isWaiting({ gear }: HeroState, slot: GearSlot) {
		const order = this.orders.get(slot);
		return (
			order !== undefined &&
			order.tier === gear[slot] &&
			this.now() < order.until
		);
	}

	/** Takes an order and gives null, or says why the Hero can't buy that. */
	order(hero: HeroState, slot: GearSlot, base: Rect): GearProblem | null {
		// What other orders cost is still in the Hero's gold.
		const spent = [...this.orders]
			.filter(([other]) => this.isWaiting(hero, other))
			.reduce((sum, [, { price }]) => sum + price, 0);
		const buyer = { ...hero, gold: hero.gold - spent };
		const problem = buyProblem(buyer, slot, base);
		if (problem) return problemOf(problem, buyer, slot);
		this.orders.set(slot, {
			tier: hero.gear[slot],
			price: nextPrice(hero, slot) ?? 0,
			until: this.now() + ANSWER_WITHIN,
		});
		return null;
	}
}

const problemOf = (
	problem: BuyProblem,
	hero: HeroState,
	slot: GearSlot,
): GearProblem => ({
	what: explainProblem(problem, hero, slot),
	...(problem === "gold" && {
		more: `for the next ${gearNames[slot].toLowerCase()}`,
	}),
});
