import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STEPS_PER_SECOND, createSimulation } from "../src/sim/simulation.ts";
import type { HeroInput } from "../src/sim/state.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

// On the map that ships, so that a change made in Tiled is checked too.
const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);
const simulation = createSimulation(map);

const PLAYER = 0;

describe("arrows on the map", () => {
	/** How far an arrow gets, shot from a place where only trees are ahead. */
	const flight = (from: { x: number; y: number }, aim: number) => {
		let state = simulation.start({
			seed: 1,
			heroes: [{ id: PLAYER, team: "blue", heroClass: "archer", ...from }],
		});
		let furthest = 0;
		for (let step = 0; step < 2 * STEPS_PER_SECOND; step++) {
			const input: HeroInput = {
				moveX: 0,
				moveY: 0,
				aim,
				buttons: { attack: step === 0, q: false, e: false },
			};
			state = simulation.step(state, { [PLAYER]: input }).state;
			furthest = Math.max(furthest, state.shots[0]?.travelled ?? 0);
		}
		return furthest;
	};
	const UP = -Math.PI / 2;

	it("stop at the trees beside the lane", () => {
		// Row 13 is forest here, so the ground is open from 448 px down.
		const { grid } = map;
		expect(grid.solid[13 * grid.width + 40]).toBe(true);
		expect(grid.solid[14 * grid.width + 40]).toBe(false);

		const standing = { x: 40.5 * 32, y: 448 + 150 };
		// The ground below an arrow is 16 px further down than the arrow.
		expect(flight(standing, UP)).toBeLessThanOrEqual(166);
		expect(flight(standing, UP)).toBeGreaterThan(166 - 14);
		expect(flight(standing, 0)).toBeGreaterThan(330);
	});

	it("can be shot away from the trees that an Archer stands against", () => {
		const against = { x: 40.5 * 32, y: 448 };

		expect(flight(against, UP)).toBe(0);
		expect(flight(against, Math.PI / 2)).toBeGreaterThan(330);
		expect(flight(against, 0)).toBeGreaterThan(330);
	});
});
