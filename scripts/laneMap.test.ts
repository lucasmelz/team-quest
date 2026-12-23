import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { balance } from "../src/sim/balance.ts";
import { withBuildings } from "../src/sim/buildings.ts";
import {
	type MatchMap,
	STEPS_PER_SECOND,
	createSimulation,
} from "../src/sim/simulation.ts";
import type { HeroInput, Team } from "../src/sim/state.ts";
import type { Point, Rect, TileGrid } from "../src/sim/tileGrid.ts";
import {
	COLLISION_LAYER,
	type TiledMap,
	laneMapFromTiled,
} from "../src/sim/tiledMap.ts";

// The map that ships, so that a change made in Tiled is checked too.
const assets = join(import.meta.dirname, "..", "public", "assets");
const tiled = JSON.parse(
	readFileSync(join(assets, "lane-map.json"), "utf8"),
) as TiledMap;
const map = laneMapFromTiled(tiled);
const { grid, lane, teams, buildings } = map;
const { tileSize } = grid;
const { body } = balance.hero;
const HERO = 0;

type Tile = { column: number; row: number };

const isOpen = ({ solid, width, height }: TileGrid, { column, row }: Tile) =>
	column >= 0 &&
	row >= 0 &&
	column < width &&
	row < height &&
	solid[row * width + column] === false;

const allTiles = Array.from({ length: grid.width * grid.height }, (_, i) => ({
	column: i % grid.width,
	row: Math.floor(i / grid.width),
}));

/** The map with extra walls. */
const withWalls = (isWall: (tile: Tile) => boolean): TileGrid => ({
	...grid,
	solid: allTiles.map((tile) => !isOpen(grid, tile) || isWall(tile)),
});

const covers = ({ x, y, width, height }: Rect, { column, row }: Tile) =>
	(column + 1) * tileSize > x &&
	column * tileSize < x + width &&
	(row + 1) * tileSize > y &&
	row * tileSize < y + height;

const footprints = [buildings.blue, buildings.red].flatMap(({ tower, core }) => [
	tower,
	core,
]);
const onBuilding = (tile: Tile) => footprints.some((rect) => covers(rect, tile));
/** The map with the Towers and Cores on it. */
const builtUp = withBuildings(grid, buildings);

/** Where a Hero stands when its body fills a tile, and the other way round. */
const inTile = ({ column, row }: Tile): Point => ({
	x: column * tileSize - body.left,
	y: row * tileSize - body.top,
});
const tileOf = ({ x, y }: Point): Tile => ({
	column: Math.floor(x / tileSize),
	row: Math.floor((y + (body.top + body.bottom) / 2) / tileSize),
});

const DIRECTIONS = ([-1, 0, 1] as const)
	.flatMap((moveX) => ([-1, 0, 1] as const).map((moveY) => ({ moveX, moveY })))
	.filter(({ moveX, moveY }) => moveX !== 0 || moveY !== 0);

/** The shortest way for a Hero from one tile to every other that it can reach. */
const waysFrom = (walls: TileGrid, start: Tile) => {
	const indexOf = ({ column, row }: Tile) => row * walls.width + column;
	const best = new Map<number, { cost: number; tile: Tile; from?: number }>();
	best.set(indexOf(start), { cost: 0, tile: start });
	const queue = [start];
	for (let tile = queue.shift(); tile; tile = queue.shift()) {
		const { column, row } = tile;
		const from = indexOf(tile);
		const costHere = best.get(from)?.cost ?? 0;
		for (const { moveX, moveY } of DIRECTIONS) {
			const next = { column: column + moveX, row: row + moveY };
			// A diagonal needs room on both sides of the corner.
			const needed = [
				next,
				{ column: next.column, row },
				{ column, row: next.row },
			];
			if (!needed.every((candidate) => isOpen(walls, candidate))) continue;
			const cost = costHere + Math.hypot(moveX, moveY);
			const known = best.get(indexOf(next));
			if (known && known.cost <= cost + 1e-9) continue;
			best.set(indexOf(next), { cost, tile: next, from });
			queue.push(next);
		}
	}
	return {
		reaches: (tile: Tile) => best.has(indexOf(tile)),
		to: (end: Tile): Tile[] => {
			const way: Tile[] = [];
			let step = best.get(indexOf(end));
			while (step) {
				way.unshift(step.tile);
				step = step.from === undefined ? undefined : best.get(step.from);
			}
			return way;
		},
	};
};

const input = (moveX: number, moveY: number): HeroInput => ({
	moveX: Math.sign(moveX) as HeroInput["moveX"],
	moveY: Math.sign(moveY) as HeroInput["moveY"],
	aim: 0,
	buttons: { attack: false, q: false, e: false },
});

/** Drives a Hero through some points like a player would, and times it. */
const walkThrough = (walls: TileGrid, points: readonly Point[]) => {
	const [start, ...rest] = points;
	if (!start) throw new Error("nowhere to start");
	// Alone on the map, without minions or Towers to fight on the way.
	const simulation = createSimulation({
		...map,
		grid: walls,
		lane: [],
		buildings: null,
	});
	let state = simulation.start({
		seed: 1,
		heroes: [{ id: HERO, team: "blue", heroClass: "knight", ...start }],
	});
	// Half a step: closer than this, a Hero would only walk past and back.
	const close = balance.hero.speed / STEPS_PER_SECOND / 2 + 0.01;
	for (const target of rest) {
		const deadline = state.step + 60 * STEPS_PER_SECOND;
		let last: Point | undefined;
		for (;;) {
			const hero = state.heroes[0];
			if (!hero) throw new Error("the Hero is gone");
			const [dx, dy] = [target.x - hero.x, target.y - hero.y];
			if (Math.abs(dx) <= close && Math.abs(dy) <= close) break;
			// Caught on a corner by a pixel or two, a player steps aside.
			const caught = last?.x === hero.x && last.y === hero.y;
			const ignored = caught ? 0 : close;
			last = hero;
			const move = input(
				Math.abs(dx) > ignored ? dx : 0,
				Math.abs(dy) > ignored ? dy : 0,
			);
			if (state.step > deadline) {
				throw new Error(
					`stuck at ${hero.x},${hero.y} on the way to ${target.x},${target.y}`,
				);
			}
			state = simulation.step(state, { [HERO]: move }).state;
		}
	}
	return state.step / STEPS_PER_SECOND;
};

const firstSpawn = (team: Team) => {
	const spawn = teams[team].spawns[0];
	if (!spawn) throw new Error(`${team} has no spawn`);
	return spawn;
};

describe("mirroring", () => {
	const mapWidth = grid.width * tileSize;
	const mirrorPoint = ({ x, y }: Point) => ({ x: mapWidth - x, y });
	const mirrorRect = (rect: Rect) => ({
		...rect,
		x: mapWidth - rect.x - rect.width,
	});

	it("gives both teams the same walls", () => {
		const uneven = allTiles.filter(
			({ column, row }) =>
				isOpen(grid, { column, row }) !==
				isOpen(grid, { column: grid.width - 1 - column, row }),
		);

		expect(uneven).toEqual([]);
	});

	it("gives both teams the same base, spawns, buildings and lane", () => {
		const { blue, red } = teams;

		expect(red.base).toEqual(mirrorRect(blue.base));
		expect(red.spawns).toEqual(blue.spawns.map(mirrorPoint));
		expect(buildings.red).toEqual({
			tower: mirrorRect(buildings.blue.tower),
			core: mirrorRect(buildings.blue.core),
		});
		expect([...lane].reverse()).toEqual(lane.map(mirrorPoint));
		expect(blue.base.x).toBeLessThan(red.base.x);
	});

	it("draws the same art, turned round", () => {
		// How Tiled marks a tile that is flipped from left to right.
		const FLIPPED = 0x80000000;
		for (const { name, data } of tiled.layers) {
			if (!data || name === COLLISION_LAYER) continue;
			const uneven = allTiles.filter(({ column, row }) => {
				const tile = data[row * grid.width + column] ?? 0;
				const other = data[(row + 1) * grid.width - 1 - column] ?? 0;
				return tile === 0
					? other !== 0
					: Math.abs(tile - other) !== FLIPPED;
			});
			expect(uneven, name).toEqual([]);
		}
	});
});

describe("places", () => {
	it.each(["blue", "red"] as const)("suit the %s team", (team) => {
		const { base, spawns } = teams[team];
		expect(spawns).toHaveLength(3);
		for (const spawn of spawns) {
			const tile = tileOf(spawn);
			expect(isOpen(builtUp, tile)).toBe(true);
			expect(covers(base, tile)).toBe(true);
		}

		const { core, tower } = buildings[team];
		const groundOf = (rect: Rect) =>
			allTiles.filter((tile) => covers(rect, tile));
		for (const tile of [...groundOf(core), ...groundOf(tower)]) {
			expect(isOpen(grid, tile)).toBe(true);
		}
		expect(groundOf(core).every((tile) => covers(base, tile))).toBe(true);
	});

	it("leave the lane at least nine tiles wide, even next to a Tower", () => {
		const [start, end] = [lane[0], lane.at(-1)];
		if (!start || !end) throw new Error("the lane has no ends");
		const { row } = tileOf(start);
		const beyondCores = { from: tileOf(start).column, to: tileOf(end).column };
		for (let column = beyondCores.from; column <= beyondCores.to; column++) {
			let [top, bottom] = [row, row];
			while (isOpen(builtUp, { column, row: top - 1 })) top--;
			while (isOpen(builtUp, { column, row: bottom + 1 })) bottom++;
			expect(bottom - top + 1).toBeGreaterThanOrEqual(9);
		}
	});
});

describe("walking", () => {
	it("from base to base along the lane takes about 20 s", () => {
		const [start, end] = [lane[0], lane.at(-1)];
		if (!start || !end) throw new Error("the lane has no ends");
		// Round the Cores by the shortest way, and along the lane in between.
		const out = waysFrom(builtUp, tileOf(firstSpawn("blue"))).to(tileOf(start));
		const home = waysFrom(builtUp, tileOf(end)).to(tileOf(firstSpawn("red")));
		const seconds = walkThrough(builtUp, [
			firstSpawn("blue"),
			...out.map(inTile),
			...lane,
			...home.map(inTile),
			firstSpawn("red"),
		]);

		expect(seconds).toBeGreaterThan(18);
		expect(seconds).toBeLessThan(22);
	});

	it.each([
		["north", -1],
		["south", 1],
	])("from base to base works by the %s side path alone", (_, side) => {
		const laneRow = tileOf(lane[0] ?? { x: 0, y: 0 }).row;
		const [from, to] = [
			teams.blue.base.x + teams.blue.base.width,
			teams.red.base.x,
		];
		// Between the bases, only what is far from the lane on that side is open.
		const onlySidePath = withWalls(
			(tile) =>
				onBuilding(tile) ||
				((tile.column + 1) * tileSize > from &&
					tile.column * tileSize < to &&
					(tile.row - laneRow) * side < 8),
		);
		const way = waysFrom(onlySidePath, tileOf(firstSpawn("blue"))).to(
			tileOf(firstSpawn("red")),
		);
		expect(way.length).toBeGreaterThan(0);

		const seconds = walkThrough(onlySidePath, way.map(inTile));
		expect(seconds).toBeLessThan(30);
	});

	it("reaches every open tile, through gaps wider than a Hero", () => {
		const start = waysFrom(builtUp, tileOf(firstSpawn("blue")));
		const open = allTiles.filter((tile) => isOpen(builtUp, tile));
		expect(open.filter((tile) => !start.reaches(tile))).toEqual([]);

		// A gap of one tile can only be entered from exactly the right pixel.
		const tight = open.filter(
			({ column, row }) =>
				![0, -1].some((dx) =>
					[0, -1].some((dy) =>
						[0, 1].every((x) =>
							[0, 1].every((y) =>
								isOpen(builtUp, { column: column + dx + x, row: row + dy + y }),
							),
						),
					),
				),
		);
		expect(tight).toEqual([]);
	});

	it("stops at every wall, and gets away from it again", () => {
		const simulation = createSimulation({
			...map,
			lane: [],
			buildings: null,
		} satisfies MatchMap);
		const stepsPerTile = Math.ceil(
			(tileSize / balance.hero.speed) * STEPS_PER_SECOND,
		);
		const wrong: string[] = [];
		for (const tile of allTiles) {
			if (!isOpen(grid, tile)) continue;
			for (const { moveX, moveY } of DIRECTIONS) {
				const from = inTile(tile);
				let state = simulation.start({
					seed: 1,
					heroes: [{ id: HERO, team: "red", heroClass: "archer", ...from }],
				});
				for (let i = 0; i < stepsPerTile; i++) {
					state = simulation.step(state, { [HERO]: input(moveX, moveY) }).state;
				}
				const { x, y } = state.heroes[0] ?? from;

				const freeX =
					moveX !== 0 &&
					isOpen(grid, { column: tile.column + moveX, row: tile.row });
				const freeY =
					moveY !== 0 &&
					isOpen(grid, { column: tile.column, row: tile.row + moveY });
				const moved = Math.hypot(x - from.x, y - from.y);
				const inWall = [x + body.left + 0.01, x + body.right - 0.01].some((bx) =>
					[y + body.top + 0.01, y + body.bottom - 0.01].some(
						(by) =>
							!isOpen(grid, {
								column: Math.floor(bx / tileSize),
								row: Math.floor(by / tileSize),
							}),
					),
				);
				if (inWall || moved > 0 !== (freeX || freeY)) {
					wrong.push(`${tile.column},${tile.row} going ${moveX},${moveY}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

it("has every tile image that it names, in the public folder", () => {
	for (const { name, image } of tiled.tilesets) {
		// A tileset kept in a file of its own would have no image here.
		expect(image, name).toBeTruthy();
		expect(existsSync(join(assets, image)), image).toBe(true);
	}
});
