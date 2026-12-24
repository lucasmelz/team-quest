import type { MatchMap } from "../../sim/simulation";

const TILE = 32;
const [WIDTH, HEIGHT] = [30, 10];

/**
 * A small open field for tests, without minions or buildings. The first Heroes
 * of both teams start face to face, and everyone else stands back.
 */
export const testMap: MatchMap = {
	grid: {
		tileSize: TILE,
		width: WIDTH,
		height: HEIGHT,
		solid: Array.from({ length: WIDTH * HEIGHT }, () => false),
	},
	teams: {
		blue: {
			base: { x: 0, y: 0, width: 64, height: 320 },
			spawns: [
				{ x: 400, y: 160 },
				{ x: 200, y: 60 },
				{ x: 200, y: 260 },
			],
		},
		red: {
			base: { x: 896, y: 0, width: 64, height: 320 },
			spawns: [
				{ x: 460, y: 160 },
				{ x: 700, y: 60 },
				{ x: 700, y: 260 },
			],
		},
	},
	lane: [],
	buildings: null,
};
