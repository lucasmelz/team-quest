import { balance } from "./balance";
import { groundBelow } from "./combat";
import type { Route } from "./route";
import { type Point, type TileGrid, isSolid } from "./tileGrid";

type Tile = { column: number; row: number };

const NEIGHBOURS: readonly Tile[] = [
	{ column: 1, row: 0 },
	{ column: -1, row: 0 },
	{ column: 0, row: 1 },
	{ column: 0, row: -1 },
	{ column: 1, row: 1 },
	{ column: 1, row: -1 },
	{ column: -1, row: 1 },
	{ column: -1, row: -1 },
];

/**
 * Finds the way back to the lane, round any walls, from everywhere on the map.
 * It returns the next place to walk to: the middle of a neighbouring tile that
 * is one tile closer to the lane.
 */
export const createWayBack = (grid: TileGrid, route: Route) => {
	const { tileSize, width, height } = grid;
	/** A position whose ground is the middle of the tile. */
	const positionIn = ({ column, row }: Tile): Point => {
		const ground = groundBelow({ x: 0, y: 0 });
		return {
			x: (column + 0.5) * tileSize - ground.x,
			y: (row + 0.5) * tileSize - ground.y,
		};
	};

	// Spreads out from the lane, one tile further each time round.
	const next: (Point | undefined)[] = [];
	const queue: Tile[] = [];
	for (let row = 0; row < height; row++) {
		for (let column = 0; column < width; column++) {
			const position = positionIn({ column, row });
			if (isSolid(grid, column, row)) continue;
			if (route.nearest(position).distance > balance.minion.laneWidth) continue;
			next[row * width + column] = position;
			queue.push({ column, row });
		}
	}
	for (const tile of queue) {
		for (const { column, row } of NEIGHBOURS) {
			const from = { column: tile.column + column, row: tile.row + row };
			if (next[from.row * width + from.column]) continue;
			// A diagonal needs room on both sides of the corner.
			if (
				isSolid(grid, from.column, from.row) ||
				isSolid(grid, from.column, tile.row) ||
				isSolid(grid, tile.column, from.row)
			) {
				continue;
			}
			next[from.row * width + from.column] = positionIn(tile);
			queue.push(from);
		}
	}

	return (from: Point): Point | undefined => {
		const { x, y } = groundBelow(from);
		return next[Math.floor(y / tileSize) * width + Math.floor(x / tileSize)];
	};
};
