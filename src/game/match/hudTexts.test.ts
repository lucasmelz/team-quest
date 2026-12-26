import { describe, expect, it } from "vitest";
import { stun } from "../../sim/effects";
import { GEAR_SLOTS, buyProblem, nextPrice } from "../../sim/gear";
import type { HeroState } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import { testMap, testMatch } from "../input/testMatch";
import { explainProblem, gearOffer, whereToBuy } from "./gearTexts";
import { healthText, whyHelpless } from "./heroTexts";

const map = testMap();
const { base } = map.teams.blue;
const IN_BASE = { x: 32, y: 32 };
const AWAY = { x: 400, y: 400 };
const BEST = { weapon: 3, armour: 3, boots: 3 } as const;

const heroWith = (change: Partial<HeroState>): HeroState => {
	const [hero] = testMatch(map, { ...AWAY, heroClass: "knight" }).heroes;
	if (!hero) throw new Error("the Hero is gone");
	return { ...hero, ...change };
};
const DEAD = { elapsed: 0, duration: 5 * STEPS_PER_SECOND } as const;
const price = nextPrice(heroWith({}), "boots") ?? 0;

describe("what the HUD says about gear", () => {
	it("is what the next tier costs, and what is missing", () => {
		const offer = (change: Partial<HeroState>) =>
			gearOffer(heroWith(change), "boots", base);
		expect(offer({ ...IN_BASE, gold: price })).toEqual({
			price,
			missing: 0,
			canBuy: true,
		});
		expect(offer({ ...IN_BASE, gold: price - 30 })).toEqual({
			price,
			missing: 30,
			canBuy: false,
		});
		expect(offer({ ...AWAY, gold: price })).toMatchObject({
			missing: 0,
			canBuy: false,
		});
		expect(offer({ ...IN_BASE, gear: BEST })).toEqual({
			price: null,
			missing: 0,
			canBuy: false,
		});
	});

	it("is why nothing was bought", () => {
		const explain = (change: Partial<HeroState>) => {
			const hero = heroWith(change);
			const problem = buyProblem(hero, "boots", base);
			return problem && explainProblem(problem, hero, "boots");
		};
		expect(explain({ ...IN_BASE, gold: price })).toBeNull();
		expect(explain({ ...IN_BASE, gold: price - 30 })).toBe(
			"You need 30 more gold",
		);
		expect(explain({ ...AWAY, gold: price })).toBe(
			"You can only buy in your base",
		);
		expect(explain({ ...IN_BASE, gear: BEST })).toBe("You have the best boots");
		expect(explain({ death: DEAD })).toBe("You can't buy while you are dead");
	});

	it("is where there is something to buy", () => {
		const where = (change: Partial<HeroState>) =>
			whereToBuy(heroWith(change), base);
		expect(where({ ...IN_BASE, gold: price })).toBe("here");
		expect(where({ ...AWAY, gold: price })).toBe("base");
		const cheapest = Math.min(
			...GEAR_SLOTS.map((slot) => nextPrice(heroWith({}), slot) ?? Infinity),
		);
		expect(where({ ...AWAY, gold: cheapest - 1 })).toBeNull();
		expect(where({ ...AWAY, gold: 9999, gear: BEST })).toBeNull();
		expect(where({ ...AWAY, gold: 9999, death: DEAD })).toBeNull();
	});
});

describe("what the HUD says about the Hero", () => {
	it("is why the player can't do anything", () => {
		expect(whyHelpless(heroWith({}))).toBeNull();
		expect(whyHelpless(heroWith({ effects: [stun(1)] }))).toBe("Stunned");
		const death = { ...DEAD, elapsed: STEPS_PER_SECOND / 2 };
		expect(whyHelpless(heroWith({ death, effects: [stun(1)] }))).toBe(
			"Respawning in 5",
		);
	});

	it("is a health of 0 only for the dead", () => {
		expect(healthText(heroWith({ health: 0.2 }))).toMatch(/^1 \/ \d+$/);
		expect(healthText(heroWith({ health: 0 }))).toMatch(/^0 \/ \d+$/);
	});
});
