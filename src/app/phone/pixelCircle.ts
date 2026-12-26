/** The side of the squares that a circle is built from, in px. */
const PIXEL = 4;

/** The corners of a circle, clockwise from the right end of its top row. */
const cornersOf = (size: number, inset: number) => {
	const radius = size / PIXEL / 2;
	/** With an odd number of squares, one is right in the middle of a row. */
	const middle = Number.isInteger(radius) ? 0 : 0.5;
	/** How far each row begins from the left side, from the top to the middle. */
	const starts = Array.from({ length: Math.ceil(radius) }, (_, row) => {
		const up = radius - row - 0.5;
		// A square belongs to the circle if its middle is inside.
		const reach = Math.sqrt(radius ** 2 - up ** 2);
		const half = Math.floor(reach + 0.5 - middle) + middle;
		return (radius - half) * PIXEL;
	});
	const topRight = starts.flatMap((start, row) => [
		[size - start, row * PIXEL] as const,
		[size - start, (row + 1) * PIXEL] as const,
	]);
	const flipDown = ([x, y]: readonly [number, number]) => [x, size - y] as const;
	const flipOver = ([x, y]: readonly [number, number]) => [size - x, y] as const;
	const right = [...topRight, ...topRight.map(flipDown).reverse()];
	const corners = [...right, ...right.map(flipOver).reverse()];
	return corners
		.filter(
			// Leaves out what is on a straight line between its neighbours.
			([x, y], index) => {
				const [lastX, lastY] = corners.at(index - 1) ?? [];
				const [nextX, nextY] = corners[(index + 1) % corners.length] ?? [];
				return !(
					(x === lastX && x === nextX) ||
					(y === lastY && y === nextY)
				);
			},
		)
		.map(([x, y]) => `${x + inset}px ${y + inset}px`);
};

/** A `clip-path` that makes a square of `size` px a circle of 4 px squares. */
export const pixelCircle = (size: number) =>
	`polygon(${cornersOf(size, 0).join(", ")})`;

/** The same circle, but only its outermost 4 px. */
export const pixelRing = (size: number) => {
	const outside = cornersOf(size, 0);
	const inside = cornersOf(size - PIXEL * 2, PIXEL);
	// Both begin and end in the same place, so nothing shows of the way between.
	const all = [...outside, outside[0], ...inside, inside[0]];
	return `polygon(evenodd, ${all.join(", ")})`;
};
