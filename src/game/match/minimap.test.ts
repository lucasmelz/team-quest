import { describe, expect, it } from "vitest";
import type { TiledMap } from "../../sim/tiledMap";
import { minion, testMap, testMatch } from "../input/testMatch";
import { drawMinimap, minimapSize, paintTerrain } from "./minimap";
import { teamColors } from "./teamColors";

const tiled: TiledMap = {
	width: 60,
	height: 60,
	tilewidth: 32,
	tilesets: [],
	layers: [],
};
const EDGE = 0x000000;
const PLAYER_EDGE = 0xffffff;

const drawn = (state: Parameters<typeof drawMinimap>[1]) => {
	const shapes: [string, ...number[]][] = [];
	const brush = {
		square: (...shape: number[]) => void shapes.push(["square", ...shape]),
		circle: (...shape: number[]) => void shapes.push(["circle", ...shape]),
	};
	drawMinimap(brush, state, 0, tiled);
	return shapes;
};

describe("the minimap", () => {
	const map = testMap();
	const start = testMatch(map, { x: 320, y: 640, heroClass: "mage" }, [
		{ x: 1600, y: 160 },
	]);
	const state = { ...start, minions: [minion(9, { x: 800, y: 800 })] };

	it("shows everyone, with the player on top in a white edge", () => {
		const shapes = drawn(state);
		expect(shapes.filter(([shape]) => shape === "square")).toHaveLength(8);
		expect(shapes.slice(8)).toEqual([
			["circle", teamColors.red, 50, 50, 2],
			["circle", EDGE, 100, 10, 5],
			["circle", teamColors.red, 100, 10, 3.5],
			["circle", PLAYER_EDGE, 20, 40, 5],
			["circle", teamColors.blue, 20, 40, 3.5],
		]);
	});

	it("leaves out the dead and what has fallen", () => {
		const shapes = drawn({
			...state,
			heroes: state.heroes.map((hero) => ({
				...hero,
				death: { elapsed: 0, duration: 90 },
			})),
			minions: [],
			buildings: state.buildings.map((building) => ({
				...building,
				health: building.kind === "tower" ? 0 : building.health,
			})),
		});
		expect(shapes).toHaveLength(4);
		expect(shapes[0]).toEqual(["square", EDGE, 7, 110, 13]);
	});

	it("paints each tile in the colour of its highest layer", () => {
		const small: TiledMap = {
			...tiled,
			width: 2,
			height: 2,
			layers: [
				{ name: "Paths", data: [0, 5, 0, 0] },
				{ name: "Flowers", data: [1, 1, 1, 1] },
				{ name: "Grass", data: [1, 1, 1, 0] },
			],
		};
		const pixels: Record<string, unknown> = {};
		const context = {
			fillStyle: "" as string | CanvasGradient | CanvasPattern,
			fillRect(x: number, y: number) {
				pixels[`${x},${y}`] = this.fillStyle;
			},
		};
		paintTerrain(context, small);
		expect(pixels).toEqual({
			"0,0": "#3b8f41",
			"1,0": "#c1934f",
			"0,1": "#3b8f41",
		});
		expect(minimapSize(small)).toEqual({ width: 4, height: 4 });
	});
});
