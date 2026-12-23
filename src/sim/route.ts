import type { Point } from "./tileGrid";

/** A line to walk along. Distances along it are from its first point. */
export type Route = {
	/** The point of the line closest to a place. */
	nearest: (place: Point) => { point: Point; distance: number; along: number };
	/**
	 * The point some way along the line, moved `offset` to the right as seen when
	 * walking. Past an end of the line, it is that end.
	 */
	pointAt: (along: number, offset: number) => Point;
};

/** The points must differ from each other, and there must be at least two. */
export const createRoute = (points: readonly Point[]): Route => {
	let length = 0;
	const parts = points.slice(1).map((end, index) => {
		const start = points[index] ?? end;
		const [x, y] = [end.x - start.x, end.y - start.y];
		const partLength = Math.hypot(x, y);
		const part = {
			start,
			begins: length,
			length: partLength,
			direction: { x: x / partLength, y: y / partLength },
		};
		length += partLength;
		return part;
	});
	const [first] = parts;
	if (!first) throw new Error("A route needs at least two points");

	return {
		nearest: (place) => {
			let best = { point: first.start, distance: Infinity, along: 0 };
			for (const { start, begins, length, direction } of parts) {
				const [x, y] = [place.x - start.x, place.y - start.y];
				const ahead = x * direction.x + y * direction.y;
				const along = Math.min(Math.max(ahead, 0), length);
				const point = {
					x: start.x + direction.x * along,
					y: start.y + direction.y * along,
				};
				const distance = Math.hypot(place.x - point.x, place.y - point.y);
				if (distance < best.distance) {
					best = { point, distance, along: begins + along };
				}
			}
			return best;
		},

		pointAt: (along, offset) => {
			const wanted = Math.min(Math.max(along, 0), length);
			const part =
				parts.find(({ begins, length }) => wanted <= begins + length) ?? first;
			const { start, begins, direction } = part;
			return {
				x: start.x + direction.x * (wanted - begins) - direction.y * offset,
				y: start.y + direction.y * (wanted - begins) + direction.x * offset,
			};
		},
	};
};
