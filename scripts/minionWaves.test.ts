import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { balance } from "../src/sim/balance.ts";
import { withBuildings } from "../src/sim/buildings.ts";
import { minionMaxHealth } from "../src/sim/minions.ts";
import { createRoute } from "../src/sim/route.ts";
import { STEPS_PER_SECOND, createSimulation } from "../src/sim/simulation.ts";
import type { MatchState, MinionState } from "../src/sim/state.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

// On the map that ships, so that a change made in Tiled is checked too.
const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);
const { grid, lane, buildings } = map;
const route = createRoute(lane);
const { body, laneWidth } = balance.minion;
const middle = (grid.width * grid.tileSize) / 2;

const openTiles = Array.from({ length: grid.width * grid.height }, (_, tile) => ({
	column: tile % grid.width,
	row: Math.floor(tile / grid.width),
})).filter(({ column, row }) => !grid.solid[row * grid.width + column]);

/** The longest tests take about a second, but CI may be busy. */
const TIMEOUT = 60_000;

/** Fewer at a time is faster, because each minion looks at all the others. */
const BATCH = 20;

const minion = (id: number, place: { x: number; y: number }): MinionState => ({
	id,
	team: "blue",
	kind: "melee",
	...place,
	moving: false,
	aim: 0,
	laneOffset: 0,
	strength: 1,
	health: minionMaxHealth({ kind: "melee", strength: 1 }),
	cooldown: 0,
	effects: [],
});

/** The map with the ground under every building as a wall. */
const builtUp = withBuildings(grid, buildings);

describe("two waves", () => {
	it("meet near the middle of the map and fight with no player involved", () => {
		const simulation = createSimulation(map);
		let state = simulation.start({ seed: 1, heroes: [] });
		const deaths: number[] = [];
		let firstFight: number | undefined;
		while (state.step < 60 * STEPS_PER_SECOND) {
			const before = state;
			const { state: after, events } = simulation.step(before, {});
			state = after;
			for (const event of events) {
				if (event.type !== "minion-hit" && event.type !== "minion-died") continue;
				const { x } =
					before.minions.find(({ id }) => id === event.minionId) ?? { x: 0 };
				firstFight ??= state.step / STEPS_PER_SECOND;
				expect(Math.abs(x - middle)).toBeLessThan(300);
				if (event.type === "minion-died") deaths.push(event.minionId);
			}
		}

		expect(firstFight).toBeLessThan(20);
		expect(deaths.length).toBeGreaterThan(4);
	});
});

describe("a whole match without players", () => {
	it("ends at 12:00 at the latest, with neither team ahead", () => {
		const simulation = createSimulation(map);
		let state = simulation.start({ seed: 1, heroes: [] });
		while (!state.result) state = simulation.step(state, {}).state;

		expect(state.step).toBeLessThanOrEqual(12 * 60 * STEPS_PER_SECOND);
		expect(state.result.winner).toBeNull();
	});
});

describe("a team without minions", () => {
	it("loses its Tower and then its Core to the other's", () => {
		const simulation = createSimulation(map);
		let state = simulation.start({ seed: 1, heroes: [] });
		const fallen: string[] = [];
		while (!state.result) {
			const { state: after, events } = simulation.step(state, {});
			for (const event of events) {
				if (event.type !== "building-destroyed") continue;
				const building = state.buildings.find(({ id }) => id === event.buildingId);
				fallen.push(`${building?.team} ${building?.kind}`);
			}
			state = {
				...after,
				minions: after.minions.filter(({ team }) => team === "blue"),
			};
		}

		expect(fallen).toEqual(["red tower", "red core"]);
		expect(state.result).toEqual({
			end: "core",
			winner: "blue",
			decidedBy: "core-health",
		});
	});
});

describe("minions on the map", () => {
	it("have room beside the lane's line, even with the buildings there", () => {
		// The lane ends in front of the Cores.
		const narrow = openTiles.filter(({ column, row }) => {
			const place = {
				x: (column + 0.5) * grid.tileSize,
				y: row * grid.tileSize,
			};
			return (
				builtUp.solid[row * grid.width + column] &&
				place.x > (lane[0]?.x ?? 0) &&
				place.x < (lane.at(-1)?.x ?? 0) &&
				route.nearest(place).distance <= laneWidth
			);
		});

		expect(narrow).toEqual([]);
	});

	it.each([
		["as it is", grid],
		["with the buildings there", builtUp],
	])("find their way from everywhere to the end of the lane, %s", (_, walls) => {
		const simulation = createSimulation({ ...map, grid: walls, buildings: null });
		const end = lane.at(-1) ?? { x: 0, y: 0 };
		const starts = openTiles.filter(
			({ column, row }) => !walls.solid[row * grid.width + column],
		);
		const setup = simulation.start({ seed: 1, heroes: [] });
		const stuck: string[] = [];
		for (let first = 0; first < starts.length; first += BATCH) {
			let state: MatchState = {
				...setup,
				// Always just after a wave, so that no other one comes.
				step: 1,
				minions: starts.slice(first, first + BATCH).map(({ column, row }, index) =>
					minion(first + index, {
						// In the corner of the tile, as close to a wall as it can be.
						x: column * grid.tileSize - body.left,
						y: row * grid.tileSize - body.top,
					}),
				),
			};
			for (let step = 0; step < 60 * STEPS_PER_SECOND; step++) {
				if (step > 0 && state.minions.every(({ moving }) => !moving)) break;
				const before = state.minions;
				state = { ...simulation.step(state, {}).state, step: 1 };
				state.minions.forEach(({ id, x, y, moving }, index) => {
					const was = before[index];
					if (moving && was?.x === x && was.y === y) stuck.push(`${id} at ${x},${y}`);
				});
			}
			for (const { id, x, y } of state.minions) {
				if (Math.hypot(end.x - x, end.y - y) > 1) {
					stuck.push(`${id} still at ${x},${y}`);
				}
			}
		}
		expect(stuck).toEqual([]);
	}, TIMEOUT);
});
