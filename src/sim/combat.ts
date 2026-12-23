import { balance } from "./balance";
import type { HeroState, MinionState, Team } from "./state";
import {
	type Box,
	type Point,
	type Rect,
	type TileGrid,
	distanceToWall,
} from "./tileGrid";

/** Anyone who can be attacked. */
export type Fighter = HeroState | MinionState;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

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

const targetBox = (fighter: Fighter) =>
	"heroClass" in fighter ? balance.hero.target : balance.minion.target;

/** Everyone that a Knight's swing hits. */
export const swingTargets = (
	knight: HeroState,
	aim: number,
	fighters: readonly Fighter[],
) => {
	const { range, arc } = balance.knight;
	return fighters.filter((fighter) => {
		if (!isEnemy(fighter, knight.team)) return false;
		const x = fighter.x - knight.x;
		const y = fighter.y - knight.y;
		const distance = Math.hypot(x, y);
		// How far away the enemy is, counting only the direction of the aim.
		const ahead = x * Math.cos(aim) + y * Math.sin(aim);
		return distance <= range && ahead >= distance * Math.cos(radians(arc / 2));
	});
};

/** How far along a line a box begins, or Infinity if the line misses it. */
const distanceToBox = (from: Point, angle: number, at: Point, box: Box) => {
	let enters = 0;
	let leaves = Infinity;
	for (const [start, direction, near, far] of [
		[from.x, Math.cos(angle), at.x + box.left, at.x + box.right],
		[from.y, Math.sin(angle), at.y + box.top, at.y + box.bottom],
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
		const away = distanceToBox(shot, shot.angle, fighter, targetBox(fighter));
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
