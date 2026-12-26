import { minionMaxHealth } from "../../sim/minions";
import { type MatchMap, createSimulation } from "../../sim/simulation";
import type { HeroClass, MatchState, MinionState, Team } from "../../sim/state";
import type { Point, TileGrid } from "../../sim/tileGrid";

const TILE = 32;
const SIZE = 60;

/** An open field with a wall wherever a tile is in `walls`, by column and row. */
const field = (walls: readonly (readonly [number, number])[]): TileGrid => ({
	tileSize: TILE,
	width: SIZE,
	height: SIZE,
	solid: Array.from({ length: SIZE * SIZE }, (_, tile) =>
		walls.some(([column, row]) => row * SIZE + column === tile),
	),
});

/** The Red Tower is in the middle of the field, and its Core to the right. */
export const testMap = (
	walls: readonly (readonly [number, number])[] = [],
): MatchMap => {
	const corner = (x: number, y: number) => ({
		base: { x, y, width: 64, height: 64 },
		spawns: [{ x: x + 32, y: y + 16 }],
	});
	return {
		grid: field(walls),
		teams: { blue: corner(0, 0), red: corner(1800, 1800) },
		lane: [],
		buildings: {
			blue: {
				tower: { x: 64, y: 1600, width: 96, height: 64 },
				core: { x: 64, y: 1728, width: 96, height: 64 },
			},
			red: {
				tower: { x: 960, y: 960, width: 96, height: 64 },
				core: { x: 1152, y: 960, width: 96, height: 64 },
			},
		},
	};
};

/** The player's Hero is Blue and has the id 0. */
export const testMatch = (
	map: MatchMap,
	me: Point & { heroClass: HeroClass },
	enemies: readonly (Point & { heroClass?: HeroClass; team?: Team })[] = [],
): MatchState => {
	const state = createSimulation(map).start({
		seed: 1,
		heroes: [
			{ id: 0, team: "blue", ...me },
			...enemies.map((enemy, index) => ({
				id: index + 1,
				team: "red" as const,
				heroClass: "knight" as const,
				...enemy,
			})),
		],
	});
	// The first wave has just come, so nobody else does for a while.
	return { ...state, step: 1 };
};

export const minion = (id: number, place: Point): MinionState => ({
	id,
	team: "red",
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
