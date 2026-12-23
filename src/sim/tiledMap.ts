import type { MatchMap } from "./simulation";
import type { Team } from "./state";
import type { Point, Rect, TileGrid } from "./tileGrid";

type TiledObject = Rect & {
	name: string;
	/** What Tiled calls the object's class. */
	type: string;
	/** Measured from the object's own position. */
	polyline?: readonly Point[];
};

/** The parts of a Tiled JSON map that the game reads. */
export type TiledMap = {
	width: number;
	height: number;
	tilewidth: number;
	tilesets: readonly { name: string; image: string }[];
	layers: readonly {
		name: string;
		/** Only on a tile layer, with 0 where there is no tile. */
		data?: readonly number[];
		/** Only on an object layer. */
		objects?: readonly TiledObject[];
	}[];
};

export type LaneMap = MatchMap & {
	/**
	 * The way along the lane for a Hero or minion, from the Blue Core to the Red
	 * one. Red's own way is the same line backwards.
	 */
	lane: readonly Point[];
	/** The ground that each building will stand on. */
	buildings: Record<Team, { tower: Rect; core: Rect }>;
};

/** Any tile on this layer is a wall. It is for the rules, not for drawing. */
export const COLLISION_LAYER = "Collision";

const layerOf = (map: TiledMap, name: string) => {
	const layer = map.layers.find((candidate) => candidate.name === name);
	if (!layer) throw new Error(`The map has no layer called ${name}`);
	return layer;
};

/** The objects with a class on a layer, for one team if one is given. */
const objectsOf = (map: TiledMap, layer: string, type: string, team?: Team) => {
	const found = (layerOf(map, layer).objects ?? []).filter(
		(object) =>
			object.type === type && (team === undefined || object.name === team),
	);
	if (found.length === 0) {
		const what = [team, type].filter(Boolean).join(" ");
		throw new Error(`The map's ${layer} layer has no ${what}`);
	}
	return found as [TiledObject, ...TiledObject[]];
};

const rectOf = ([{ x, y, width, height }]: [TiledObject, ...unknown[]]): Rect => ({
	x,
	y,
	width,
	height,
});

const gridOf = (map: TiledMap): TileGrid => {
	const { data } = layerOf(map, COLLISION_LAYER);
	return {
		width: map.width,
		height: map.height,
		tileSize: map.tilewidth,
		solid: Array.from(
			{ length: map.width * map.height },
			(_, tile) => (data?.[tile] ?? 0) !== 0,
		),
	};
};

/** Reads the rules' side of a map. It throws if something is missing. */
export const laneMapFromTiled = (map: TiledMap): LaneMap => {
	const teamOf = (team: Team) => ({
		base: rectOf(objectsOf(map, "Bases", "base", team)),
		spawns: objectsOf(map, "Spawns", "spawn", team).map(({ x, y }) => ({ x, y })),
	});
	const buildingsOf = (team: Team) => ({
		tower: rectOf(objectsOf(map, "Buildings", "tower", team)),
		core: rectOf(objectsOf(map, "Buildings", "core", team)),
	});
	const [lane] = objectsOf(map, "Lane", "lane");
	return {
		grid: gridOf(map),
		teams: { blue: teamOf("blue"), red: teamOf("red") },
		lane: (lane.polyline ?? []).map(({ x, y }) => ({
			x: lane.x + x,
			y: lane.y + y,
		})),
		buildings: { blue: buildingsOf("blue"), red: buildingsOf("red") },
	};
};
