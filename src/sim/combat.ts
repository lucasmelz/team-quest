import { balance } from "./balance";
import type { BuildingState, HeroState, MinionState, Team } from "./state";
import {
	type Box,
	type Point,
	type Rect,
	type TileGrid,
	distanceToWall,
} from "./tileGrid";

/** Anyone who can be attacked. */
export type Fighter = HeroState | MinionState | BuildingState;

export const isBuilding = (fighter: Fighter): fighter is BuildingState =>
	"ground" in fighter;

export const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Where something stands. Positions are at chest height, but walls and bases
 * are areas of the ground.
 */
export const groundBelow = ({ x, y }: Point): Point => {
	const { left, right, top, bottom } = balance.hero.body;
	return { x: x + (left + right) / 2, y: y + (top + bottom) / 2 };
};

export const isInBase = (position: Point, base: Rect) => {
	const { x, y } = groundBelow(position);
	return (
		x >= base.x &&
		x <= base.x + base.width &&
		y >= base.y &&
		y <= base.y + base.height
	);
};

/** Whether a fighter is alive and on the other side. */
export const isEnemy = (fighter: Fighter, team: Team) =>
	fighter.team !== team && fighter.health > 0;

const limit = (value: number, from: number, to: number) =>
	Math.min(Math.max(value, from), to);

/**
 * Where to aim at a fighter from some place, at chest height. It is the
 * position of a Hero or minion, and the closest part of a building.
 */
export const aimPoint = (fighter: Fighter, from: Point): Point => {
	if (!isBuilding(fighter)) return fighter;
	const { x, y, width, height } = fighter.ground;
	const { depth } = balance.building;
	const ground = groundBelow(from);
	return {
		x: from.x + limit(ground.x, x + depth, x + width - depth) - ground.x,
		y: from.y + limit(ground.y, y + depth, y + height - depth) - ground.y,
	};
};

/** Whether a shot would get to a fighter, or at least to someone before it. */
export const isInSight = (grid: TileGrid, from: Point, fighter: Fighter) => {
	const { x, y } = aimPoint(fighter, from);
	const [angle, distance] = [
		Math.atan2(y - from.y, x - from.x),
		Math.hypot(x - from.x, y - from.y),
	];
	// Buildings are walls too, and the place to aim at is inside them.
	const inside = isBuilding(fighter) ? balance.building.depth * 1.5 : 0;
	return (
		distanceToWall(grid, groundBelow(from), angle, distance) >= distance - inside
	);
};

/** The part of the map where a shot touches a fighter. */
const targetArea = (fighter: Fighter): Box => {
	if (isBuilding(fighter)) {
		// Its ground, seen from chest height. The extra pixel makes a shot hit
		// the building before it meets the same place as a wall.
		const { x, y, width, height } = fighter.ground;
		const chest = groundBelow({ x: 0, y: 0 });
		return {
			left: x - chest.x - 1,
			right: x + width - chest.x + 1,
			top: y - chest.y - 1,
			bottom: y + height - chest.y + 1,
		};
	}
	const { left, right, top, bottom } =
		"heroClass" in fighter ? balance.hero.target : balance.minion.target;
	return {
		left: fighter.x + left,
		right: fighter.x + right,
		top: fighter.y + top,
		bottom: fighter.y + bottom,
	};
};

/** Everyone that a Knight's swing hits. */
export const swingTargets = (
	knight: HeroState,
	aim: number,
	fighters: readonly Fighter[],
) => {
	const { range, arc } = balance.knight;
	return fighters.filter((fighter) => {
		if (!isEnemy(fighter, knight.team)) return false;
		// A building is so wide that its closest part may be off to one side.
		if (
			isBuilding(fighter) &&
			distanceToArea(knight, aim, targetArea(fighter)) <= range
		) {
			return true;
		}
		const place = aimPoint(fighter, knight);
		const x = place.x - knight.x;
		const y = place.y - knight.y;
		const distance = Math.hypot(x, y);
		// How far away the enemy is, counting only the direction of the aim.
		const ahead = x * Math.cos(aim) + y * Math.sin(aim);
		return distance <= range && ahead >= distance * Math.cos(radians(arc / 2));
	});
};

/** Everyone on the other side within some distance of a place. */
export const areaTargets = (
	centre: Point,
	radius: number,
	team: Team,
	fighters: readonly Fighter[],
) =>
	fighters.filter((fighter) => {
		if (!isEnemy(fighter, team)) return false;
		const { x, y } = aimPoint(fighter, centre);
		return Math.hypot(x - centre.x, y - centre.y) <= radius;
	});

/** How far along a line an area begins, or Infinity if the line misses it. */
export const distanceToArea = (from: Point, angle: number, area: Box) => {
	let enters = 0;
	let leaves = Infinity;
	for (const [start, direction, near, far] of [
		[from.x, Math.cos(angle), area.left, area.right],
		[from.y, Math.sin(angle), area.top, area.bottom],
	] as const) {
		if (direction === 0) {
			if (start < near || start > far) return Infinity;
			continue;
		}
		const one = (near - start) / direction;
		const other = (far - start) / direction;
		enters = Math.max(enters, Math.min(one, other));
		leaves = Math.min(leaves, Math.max(one, other));
	}
	return enters <= leaves ? enters : Infinity;
};

type Flight = Point & { team: Team; angle: number; travelled: number };

/**
 * Moves a shot on by some distance. It ends at the first enemy it touches, at a
 * wall or at its range, whichever comes first.
 */
export const flyShot = <Shot extends Flight>(
	grid: TileGrid,
	fighters: readonly Fighter[],
	shot: Shot,
	distance: number,
	range: number,
): { shot: Shot; ended: boolean; hit: Fighter | null } => {
	const wanted = Math.min(distance, range - shot.travelled);
	const free = distanceToWall(grid, groundBelow(shot), shot.angle, wanted);

	let flown = free;
	let hit: Fighter | null = null;
	for (const fighter of fighters) {
		if (!isEnemy(fighter, shot.team)) continue;
		const away = distanceToArea(shot, shot.angle, targetArea(fighter));
		if (away < flown || (away === flown && !hit)) {
			flown = away;
			hit = fighter;
		}
	}

	const travelled = shot.travelled + flown;
	return {
		shot: {
			...shot,
			x: shot.x + Math.cos(shot.angle) * flown,
			y: shot.y + Math.sin(shot.angle) * flown,
			travelled,
		},
		ended: hit !== null || free < distance || travelled >= range,
		hit,
	};
};
