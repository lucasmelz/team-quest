import { describe, expect, it } from "vitest";
import { balance } from "../../sim/balance";
import { createSimulation } from "../../sim/simulation";
import type { HeroClass, HeroInput, MatchState } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import { testMap, testMatch } from "../input/testMatch";
import { createReach } from "./reach";

// A wall to the right, and one that only an arrow to the upper right meets.
const map = testMap([
	[17, 12],
	[17, 13],
	[20, 8],
]);
const ME = { x: 400, y: 400 };
const DIRECTIONS = [0, 0.4, -0.6, 1.2, Math.PI / 2, Math.PI, -2];

const reach = createReach(map);
const { step } = createSimulation(map);

/** What really happens after an ability, until it is over. */
const use = (heroClass: HeroClass, aim: number) => {
	const press: HeroInput = {
		moveX: 0,
		moveY: 0,
		aim,
		buttons: { attack: false, q: true, e: false },
	};
	const wait = { ...press, buttons: { attack: false, q: false, e: false } };
	let state: MatchState = testMatch(map, { ...ME, heroClass });
	const events = [];
	/** Where each shot was last, by its id. */
	const shots = new Map<number, Point & { travelled: number }>();
	for (let i = 0; i < 60; i++) {
		const next = step(state, { 0: i === 0 ? press : wait });
		state = next.state;
		events.push(...next.events);
		for (const shot of state.shots) shots.set(shot.id, shot);
	}
	const [hero] = state.heroes;
	if (!hero) throw new Error("the Hero is gone");
	return { hero, events, shots: [...shots.values()] };
};
const away = ({ x, y }: Point) => Math.hypot(x - ME.x, y - ME.y);

describe("what a marker shows", () => {
	it.each(DIRECTIONS)("is how far a Charge goes, towards %d", (aim) => {
		const { hero } = use("knight", aim);
		// A body slides a little along the edge of a wall.
		expect(Math.abs(reach.charge(ME, aim) - away(hero))).toBeLessThan(1);
	});

	it.each(DIRECTIONS)("is where a Fireball explodes, towards %d", (aim) => {
		const { events } = use("mage", aim);
		const explosion = events.find(({ type }) => type === "fireball-exploded");
		if (explosion?.type !== "fireball-exploded") throw new Error("no explosion");
		expect(reach.fireball(ME, aim)).toBeCloseTo(away(explosion), 1);
	});

	it.each(DIRECTIONS)("is how far each arrow of a Volley flies, towards %d", (aim) => {
		const { shots } = use("archer", aim);
		const arrows = reach.arrows(ME, aim);
		expect(shots).toHaveLength(arrows.length);
		const stride = balance.arrow.speed / 30;
		arrows.forEach(({ angle, distance }, index) => {
			const shot = shots[index];
			if (!shot) throw new Error("an arrow is missing");
			expect(Math.cos(angle - Math.atan2(shot.y - ME.y, shot.x - ME.x))).toBeCloseTo(1);
			// It is gone in the step in which it would get to the end.
			expect(shot.travelled).toBeLessThanOrEqual(distance);
			expect(shot.travelled).toBeGreaterThanOrEqual(distance - stride - 0.01);
		});
		const fan = reach.fan(ME, aim);
		expect(fan[0]).toEqual(arrows[0]);
		expect(fan.at(-1)).toEqual(arrows.at(-1));
	});

	it("is the whole range in the open, and less at a wall", () => {
		expect(reach.fireball(ME, Math.PI)).toBe(balance.mage.fireball.range);
		expect(reach.charge(ME, Math.PI)).toBe(balance.knight.charge.distance);
		expect(reach.fireball(ME, 0)).toBe(17 * 32 - ME.x);
		expect(reach.charge(ME, 0)).toBeCloseTo(17 * 32 - ME.x - 16, 1);
	});
});
