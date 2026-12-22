import type { TileGrid } from "./tileGrid";

/** The parts of a Tiled JSON map that the simulation reads. */
export type TiledMap = {
	width: number;
	height: number;
	tilewidth: number;
	layers: readonly { name: string; data?: readonly number[] }[];
};

/** Any tile on one of these layers is a wall. */
const SOLID_LAYERS = ["Water", "Trees"];

export const gridFromTiled = (map: TiledMap): TileGrid => {
	const layers = map.layers.filter(({ name }) => SOLID_LAYERS.includes(name));
	return {
		width: map.width,
		height: map.height,
		tileSize: map.tilewidth,
		// Tiled writes 0 where a layer has no tile.
		solid: Array.from({ length: map.width * map.height }, (_, tile) =>
			layers.some(({ data }) => (data?.[tile] ?? 0) !== 0),
		),
	};
};
