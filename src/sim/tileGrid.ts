/** Which tiles of a map are walls. Everything outside the map is one too. */
export type TileGrid = {
	/** In tiles. */
	width: number;
	height: number;
	/** In pixels. */
	tileSize: number;
	/** One entry per tile, row by row from the top left. */
	solid: readonly boolean[];
};

export type Point = { x: number; y: number };

/** An area of the map in pixels. `x` and `y` are its top left corner. */
export type Rect = { x: number; y: number; width: number; height: number };

/** The sides of a box, measured from the position it belongs to. */
export type Box = { left: number; right: number; top: number; bottom: number };

/** Touching a wall is not overlapping it, whatever the rounding. */
const TOUCHING = 1e-6;

export const isSolid = (grid: TileGrid, column: number, row: number) =>
	column < 0 ||
	row < 0 ||
	column >= grid.width ||
	row >= grid.height ||
	grid.solid[row * grid.width + column] === true;

/** The first and last tile, along one axis, that a stretch of pixels covers. */
const tilesCovered = (grid: TileGrid, from: number, to: number) => ({
	first: Math.floor((from + TOUCHING) / grid.tileSize),
	last: Math.ceil((to - TOUCHING) / grid.tileSize) - 1,
});

/**
 * Where a box ends up along one axis. It checks every line of tiles on the
 * way, so no distance is long enough to jump through a wall.
 */
const slide = (
	grid: TileGrid,
	position: number,
	distance: number,
	[near, far]: readonly [number, number],
	isBlocked: (line: number) => boolean,
) => {
	const target = position + distance;
	const now = tilesCovered(grid, position + near, position + far);
	const then = tilesCovered(grid, target + near, target + far);
	for (let line = now.last + 1; line <= then.last; line++) {
		if (isBlocked(line)) return line * grid.tileSize - far;
	}
	for (let line = now.first - 1; line >= then.first; line--) {
		if (isBlocked(line)) return (line + 1) * grid.tileSize - near;
	}
	return target;
};

/**
 * Moves a box and stops it at walls. Each axis moves on its own, so a box
 * pushed diagonally into a wall slides along it.
 */
export const moveBox = (
	grid: TileGrid,
	from: Point,
	box: Box,
	distance: Point,
): Point => {
	const anySolid = (
		{ first, last }: { first: number; last: number },
		isSolidAt: (tile: number) => boolean,
	) => {
		for (let tile = first; tile <= last; tile++) {
			if (isSolidAt(tile)) return true;
		}
		return false;
	};

	const rows = tilesCovered(grid, from.y + box.top, from.y + box.bottom);
	const x = slide(grid, from.x, distance.x, [box.left, box.right], (column) =>
		anySolid(rows, (row) => isSolid(grid, column, row)),
	);
	const columns = tilesCovered(grid, x + box.left, x + box.right);
	const y = slide(grid, from.y, distance.y, [box.top, box.bottom], (row) =>
		anySolid(columns, (column) => isSolid(grid, column, row)),
	);
	return { x, y };
};

/** How far a line can go before it meets a wall, up to `distance`. */
export const distanceToWall = (
	grid: TileGrid,
	from: Point,
	angle: number,
	distance: number,
): number => {
	const directionX = Math.cos(angle);
	const directionY = Math.sin(angle);
	let column = Math.floor(from.x / grid.tileSize);
	let row = Math.floor(from.y / grid.tileSize);
	/** How far along the line it leaves a tile, on one axis. */
	const leaves = (start: number, tile: number, direction: number) => {
		if (direction === 0) return Infinity;
		const edge = (direction > 0 ? tile + 1 : tile) * grid.tileSize;
		return (edge - start) / direction;
	};

	let travelled = 0;
	while (travelled < distance) {
		if (isSolid(grid, column, row)) return travelled;
		const throughSide = leaves(from.x, column, directionX);
		const throughEnd = leaves(from.y, row, directionY);
		if (throughSide < throughEnd) column += Math.sign(directionX);
		else row += Math.sign(directionY);
		travelled = Math.min(throughSide, throughEnd);
	}
	return distance;
};

/** The corners of a box, a little inside it, because touching a wall is fine. */
const cornersOf = ({ x, y }: Point, box: Box, inside: number): Point[] =>
	[box.left + inside, box.right - inside].flatMap((cornerX) =>
		[box.top + inside, box.bottom - inside].map((cornerY) => ({
			x: x + cornerX,
			y: y + cornerY,
		})),
	);

/**
 * How far a box can go before it meets a wall, up to `distance`. The box must
 * not be larger than a tile: then nothing fits between the lines that its
 * corners draw.
 */
export const boxDistanceToWall = (
	grid: TileGrid,
	from: Point,
	box: Box,
	angle: number,
	distance: number,
) =>
	Math.min(
		...cornersOf(from, box, 0.01).map((corner) =>
			distanceToWall(grid, corner, angle, distance),
		),
	);

/**
 * Whether a box can go straight from one place to another without meeting a
 * wall. Like above, the box must not be larger than a tile.
 */
export const isWayClear = (grid: TileGrid, from: Point, to: Point, box: Box) => {
	const [x, y] = [to.x - from.x, to.y - from.y];
	const [angle, distance] = [Math.atan2(y, x), Math.hypot(x, y)];
	// No deeper than `moveBox` counts as touching, or whoever goes there could
	// walk on into the wall.
	return cornersOf(from, box, TOUCHING).every(
		(corner) => distanceToWall(grid, corner, angle, distance) >= distance,
	);
};
