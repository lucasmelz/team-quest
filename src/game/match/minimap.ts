import type { HeroState, MatchState } from "../../sim/state";
import { COLLISION_LAYER, type TiledMap } from "../../sim/tiledMap";
import { teamColors } from "./teamColors";

/** What the minimap shows, on a computer and on a phone. */

/** Its pixels for each tile of the map. */
const SCALE = 2;
/** The side of a square. A Core is the larger one. */
const BUILDING_SIZE = { tower: 7, core: 11 };
/** Half the width of a circle, and of the one behind it that makes its edge. */
const RADIUS = { minion: 2, hero: 3.5, heroEdge: 5 };
const COLORS = { edge: 0x000000, playerEdge: 0xffffff };

/** The colour of a tile is that of the last of these layers with a tile there. */
const LAYER_COLOURS = [
	["Grass", "#3b8f41"],
	["Paths", "#c1934f"],
	["Stone", "#c9cdb4"],
	[COLLISION_LAYER, "#123f26"],
] as const;

export const minimapSize = ({ width, height }: TiledMap) => ({
	width: width * SCALE,
	height: height * SCALE,
});

/** Paints the ground, with one pixel for each tile. */
export const paintTerrain = (
	context: Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect">,
	map: TiledMap,
) => {
	for (const [name, colour] of LAYER_COLOURS) {
		context.fillStyle = colour;
		map.layers
			.find((layer) => layer.name === name)
			?.data?.forEach((tile, index) => {
				if (tile === 0) return;
				context.fillRect(index % map.width, Math.floor(index / map.width), 1, 1);
			});
	}
};

/** Draws one shape around the middle that it is given. */
export type MinimapBrush = {
	square: (color: number, x: number, y: number, side: number) => void;
	circle: (color: number, x: number, y: number, radius: number) => void;
};

/** Draws everyone who is alive over the ground, from the bottom up. */
export const drawMinimap = (
	{ square, circle }: MinimapBrush,
	{ heroes, minions, buildings }: MatchState,
	playerId: number,
	{ tilewidth }: TiledMap,
) => {
	const scale = SCALE / tilewidth;
	for (const { team, kind, ground, health } of buildings) {
		if (health <= 0) continue;
		const size = BUILDING_SIZE[kind];
		const x = (ground.x + ground.width / 2) * scale;
		const y = (ground.y + ground.height / 2) * scale;
		square(COLORS.edge, x, y, size + 2);
		square(teamColors[team], x, y, size);
	}
	for (const { team, x, y } of minions) {
		circle(teamColors[team], x * scale, y * scale, RADIUS.minion);
	}
	// The player's own Hero is on top and stands out by its white edge.
	const isPlayer = (hero: HeroState) => Number(hero.id === playerId);
	const inOrder = heroes
		.filter(({ death }) => !death)
		.sort((a, b) => isPlayer(a) - isPlayer(b));
	for (const { id, team, x, y } of inOrder) {
		const edge = id === playerId ? COLORS.playerEdge : COLORS.edge;
		circle(edge, x * scale, y * scale, RADIUS.heroEdge);
		circle(teamColors[team], x * scale, y * scale, RADIUS.hero);
	}
};
