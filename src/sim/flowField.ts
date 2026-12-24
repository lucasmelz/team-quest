import { balance } from "./balance";
import { groundBelow } from "./combat";
import type { HeroInput } from "./state";
import { STEPS_PER_SECOND } from "./time";
import { type Point, type TileGrid, isSolid, isWayClear, moveBox } from "./tileGrid";

export type Move = Pick<HeroInput, "moveX" | "moveY">;

export const STAND: Move = { moveX: 0, moveY: 0 };

const { prices, boots } = balance.gear;
/** With the best boots. */
const FASTEST = balance.hero.speed * (1 + boots.speed * prices.length);
/** Half a step. Closer than this, a Hero would only walk past and back. */
const CLOSE = FASTEST / STEPS_PER_SECOND / 2 + 0.01;

/** How many ways to moving goals to keep. Each is about 30 KB. */
const MOST_KNOWN = 300;
/** By how much a corner may be in the way of a Hero who walks around it. */
const CAUGHT = 6;

const towards = (distance: number) =>
	Math.abs(distance) <= CLOSE ? 0 : distance > 0 ? 1 : -1;

/**
 * Walks to a place with the keys: first diagonally, then straight. Caught on a
 * corner by a few pixels, it steps aside like a player would.
 */
export const moveTo = (grid: TileGrid, from: Point, to: Point): Move => {
	const { body } = balance.hero;
	const move = { moveX: towards(to.x - from.x), moveY: towards(to.y - from.y) } as const;
	const isBlocked = (start: Point) => {
		const { x, y } = moveBox(grid, start, body, { x: move.moveX, y: move.moveY });
		return x === start.x && y === start.y;
	};
	const isStraight = (move.moveX === 0) !== (move.moveY === 0);
	if (!isStraight || !isBlocked(from)) return move;
	for (const side of [1, -1] as const) {
		const aside = move.moveX === 0 ? { x: side, y: 0 } : { x: 0, y: side };
		const beside = moveBox(grid, from, body, {
			x: aside.x * CAUGHT,
			y: aside.y * CAUGHT,
		});
		if (isBlocked(beside)) continue;
		return move.moveX === 0 ? { ...move, moveX: side } : { ...move, moveY: side };
	}
	return move;
};

/**
 * Whether nothing is in the way that `moveTo` takes. A corner that it can step
 * around doesn't count.
 */
export const canWalk = (grid: TileGrid, from: Point, to: Point) => {
	const { left, right, top, bottom } = balance.hero.body;
	const body = {
		left: left + CAUGHT,
		right: right - CAUGHT,
		top: top + CAUGHT,
		bottom: bottom - CAUGHT,
	};
	const turn = turnOnTheWay(from, to);
	return isWayClear(grid, from, turn, body) && isWayClear(grid, turn, to, body);
};

/** Where `moveTo` turns from the diagonal to the straight part of the way. */
const turnOnTheWay = (from: Point, to: Point): Point => {
	const [x, y] = [to.x - from.x, to.y - from.y];
	const diagonal = Math.min(Math.abs(x), Math.abs(y));
	return {
		x: from.x + Math.sign(x) * diagonal,
		y: from.y + Math.sign(y) * diagonal,
	};
};

const DIRECTIONS = [-1, 0, 1]
	.flatMap((x) => [-1, 0, 1].map((y) => ({ x, y })))
	.filter(({ x, y }) => x !== 0 || y !== 0);

/** The shortest ways from everywhere to the closest of some goals. */
export type FlowField = {
	/** How to walk on from a place. Nothing if it is a goal, or has no way to one. */
	moveFrom: (hero: Point) => Move | null;
	/** How long that way is, give or take a tile. Infinity if there is none. */
	distanceFrom: (hero: Point) => number;
};

type FlowFieldOptions = {
	/** All of these are asked about the position of a Hero at a corner. */
	isGoal: (place: Point) => boolean;
	/** Closes more of the map than its walls. */
	isOpen?: (place: Point) => boolean;
	/** Makes the way through a place longer than it is. */
	costAt?: (place: Point) => number;
};

/**
 * Finds ways on one map. They go from corner to corner of the tiles, and only
 * where all four tiles around a corner are open. So a Hero, who is as large as a
 * tile, never gets caught. `reach` is how long a way to a moving goal can be.
 */
export const createWayFinder = (grid: TileGrid, reach: number) => {
	const { tileSize, width, height } = grid;
	const chest = groundBelow({ x: 0, y: 0 });
	const rowLength = width + 1;
	/** Where a Hero is at each corner, if there is room for one. */
	const places = Array.from(
		{ length: rowLength * (height + 1) },
		(_, corner): Point | null => {
			const column = corner % rowLength;
			const row = Math.floor(corner / rowLength);
			const isBlocked = [column - 1, column].some((x) =>
				[row - 1, row].some((y) => isSolid(grid, x, y)),
			);
			if (isBlocked) return null;
			return { x: column * tileSize - chest.x, y: row * tileSize - chest.y };
		},
	);

	/**
	 * The corner that a Hero stands around, or else the closest one. Of two that
	 * are as close, it is the one with less `cost`.
	 */
	const cornerNear = (hero: Point, cost: (corner: number) => number) => {
		const ground = groundBelow(hero);
		const nearest =
			Math.round(ground.y / tileSize) * rowLength +
			Math.round(ground.x / tileSize);
		let best: { corner: number; away: number; cost: number } | undefined;
		for (const { x, y } of [{ x: 0, y: 0 }, ...DIRECTIONS]) {
			const corner = nearest + y * rowLength + x;
			const place = places[corner];
			if (!place || cost(corner) === Infinity) continue;
			const away = Math.max(
				Math.abs(place.x - hero.x),
				Math.abs(place.y - hero.y),
				tileSize / 2,
			);
			const isBetter =
				!best ||
				away < best.away - 1e-6 ||
				(away < best.away + 1e-6 && cost(corner) < best.cost);
			if (isBetter) best = { corner, away, cost: cost(corner) };
		}
		return best;
	};

	const spreadFrom = (
		goals: number[],
		isOpen: (place: Point) => boolean,
		costAt: (place: Point) => number,
		longest = Infinity,
	): FlowField => {
		const costs = new Float32Array(places.length).fill(Infinity);
		const next = new Int32Array(places.length).fill(-1);
		for (const goal of goals) costs[goal] = 0;
		const isFree = (corner: number) => {
			const place = places[corner];
			return place != null && isOpen(place);
		};
		// From the goals, and again from wherever it finds a better way.
		const queue = [...goals];
		for (const corner of queue) {
			for (const { x, y } of DIRECTIONS) {
				const from = corner + y * rowLength + x;
				const place = places[from];
				if (!place) continue;
				const cost =
					(costs[corner] ?? 0) + Math.hypot(x, y) * tileSize * costAt(place);
				if (cost > longest || cost >= (costs[from] ?? 0) - 0.01) continue;
				if (!isOpen(place)) continue;
				// A diagonal needs room on both sides.
				if (x !== 0 && y !== 0) {
					if (!isFree(corner + x) || !isFree(corner + y * rowLength)) continue;
				}
				costs[from] = cost;
				next[from] = corner;
				queue.push(from);
			}
		}

		const costOf = (corner: number) => costs[corner] ?? Infinity;
		return {
			moveFrom: (hero) => {
				const near = cornerNear(hero, costOf);
				if (!near || near.cost === 0) return null;
				// Inside the four tiles, it can go straight for the next ones.
				const isAround = near.away <= tileSize / 2 + 1e-6;
				const target = places[isAround ? (next[near.corner] ?? -1) : near.corner];
				return target ? moveTo(grid, hero, target) : null;
			},
			distanceFrom: (hero) => cornerNear(hero, costOf)?.cost ?? Infinity,
		};
	};

	const waysTo = ({
		isGoal,
		isOpen = () => true,
		costAt = () => 1,
	}: FlowFieldOptions) => {
		const goals = places.flatMap((place, corner) =>
			place && isOpen(place) && isGoal(place) ? [corner] : [],
		);
		return spreadFrom(goals, isOpen, costAt);
	};

	const known = new Map<number, FlowField>();
	return {
		waysTo,
		/**
		 * The ways to someone who may move on, from no further than `reach`. It
		 * remembers the latest ones.
		 */
		waysToPlace: (goal: Point): FlowField | undefined => {
			const corner = cornerNear(goal, () => 0)?.corner;
			if (corner === undefined) return undefined;
			let ways = known.get(corner);
			if (!ways) {
				if (known.size >= MOST_KNOWN) known.clear();
				ways = spreadFrom([corner], () => true, () => 1, reach);
				known.set(corner, ways);
			}
			return ways;
		},
	};
};
