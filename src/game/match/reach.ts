import { balance } from "../../sim/balance";
import { withBuildings } from "../../sim/buildings";
import { groundBelow, radians } from "../../sim/combat";
import type { MatchMap } from "../../sim/simulation";
import {
	type Point,
	boxDistanceToWall,
	distanceToWall,
} from "../../sim/tileGrid";

/** From one side of a Volley's area to the other, in so many parts. */
const FAN_PARTS = 40;

/** A direction, and how far something gets that way. */
export type Ray = { angle: number; distance: number };

/** Finds how far things get on one map if they meet nobody. */
export const createReach = ({
	grid: ground,
	buildings: places,
}: Pick<MatchMap, "grid" | "buildings">) => {
	// The same walls as in the match itself.
	const grid = withBuildings(ground, places);

	const shot = (from: Point, angle: number, range: number) =>
		distanceToWall(grid, groundBelow(from), angle, range);

	/** Some shots next to each other, spread evenly over a Volley's arc. */
	const volley = (from: Point, aim: number, count: number): Ray[] =>
		Array.from({ length: count }, (_, index) => {
			const side = index / (count - 1) - 0.5;
			const angle = aim + radians(balance.archer.volley.arc * side);
			return { angle, distance: shot(from, angle, balance.archer.range) };
		});

	return {
		shot,
		/** How far a Hero moves, which is wider than a shot. */
		charge: (from: Point, angle: number) =>
			boxDistanceToWall(
				grid,
				from,
				balance.hero.body,
				angle,
				balance.knight.charge.distance,
			),
		fireball: (from: Point, angle: number) =>
			shot(from, angle, balance.mage.fireball.range),
		/** Each arrow of a Volley. */
		arrows: (from: Point, aim: number) =>
			volley(from, aim, balance.archer.volley.arrows),
		/** The edge of everything between the first arrow and the last. */
		fan: (from: Point, aim: number) => volley(from, aim, FAN_PARTS + 1),
	};
};
export type Reach = ReturnType<typeof createReach>;
