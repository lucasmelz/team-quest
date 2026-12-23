import { balance } from "./balance";
import { type Fighter, groundBelow, isEnemy } from "./combat";
import type {
	BuildingKind,
	BuildingState,
	HeroState,
	MatchEvent,
	MinionState,
	Team,
} from "./state";
import { STEPS_PER_SECOND } from "./time";
import type { Point, Rect, TileGrid } from "./tileGrid";

/** The ground that each team's buildings stand on. */
export type BuildingPlaces = Record<Team, Record<BuildingKind, Rect>>;

/** How many steps pass between two attacks of a Tower. */
export const TOWER_ATTACK_STEPS = Math.round(
	balance.tower.attackTime * STEPS_PER_SECOND,
);

export const buildingMaxHealth = (kind: BuildingKind) => balance[kind].health;

/** The buildings at the start of a match. */
export const placeBuildings = (
	places: BuildingPlaces | null,
	firstId: number,
): BuildingState[] => {
	if (!places) return [];
	let id = firstId;
	return (["blue", "red"] as const).flatMap((team) =>
		(["tower", "core"] as const).map(
			(kind): BuildingState => ({
				id: id++,
				team,
				kind,
				ground: places[team][kind],
				health: buildingMaxHealth(kind),
				cooldown: 0,
				target: null,
			}),
		),
	);
};

/** The map with a wall wherever a building stands. */
export const withBuildings = (
	grid: TileGrid,
	places: BuildingPlaces | null,
): TileGrid => {
	if (!places) return grid;
	const { tileSize, width } = grid;
	const grounds = [places.blue, places.red].flatMap(({ tower, core }) => [
		tower,
		core,
	]);
	return {
		...grid,
		solid: grid.solid.map((solid, tile) => {
			const x = (tile % width) * tileSize;
			const y = Math.floor(tile / width) * tileSize;
			return (
				solid ||
				grounds.some(
					(ground) =>
						x + tileSize > ground.x &&
						x < ground.x + ground.width &&
						y + tileSize > ground.y &&
						y < ground.y + ground.height,
				)
			);
		}),
	};
};

/** Whether a building can't be damaged: a Core, while its Tower stands. */
export const isProtected = (
	{ kind, team }: BuildingState,
	buildings: readonly BuildingState[],
) =>
	kind === "core" &&
	buildings.some(
		(other) => other.kind === "tower" && other.team === team && other.health > 0,
	);

/** The middle of a building, at the height of a Hero's position. */
export const middleOf = ({ ground }: Pick<BuildingState, "ground">): Point => {
	const chest = groundBelow({ x: 0, y: 0 });
	return {
		x: ground.x + ground.width / 2 - chest.x,
		y: ground.y + ground.height / 2 - chest.y,
	};
};

type Unit = HeroState | MinionState;

const distanceFrom = (tower: BuildingState, { x, y }: Unit) => {
	const middle = middleOf(tower);
	return Math.hypot(x - middle.x, y - middle.y);
};
const isInRange = (tower: BuildingState, unit: Unit) =>
	distanceFrom(tower, unit) <= balance.tower.range;

const chooseTarget = (
	tower: BuildingState,
	heroes: readonly HeroState[],
	minions: readonly MinionState[],
): BuildingState["target"] => {
	const inReach = (units: readonly Unit[]) =>
		units.filter((unit) => isEnemy(unit, tower.team) && isInRange(tower, unit));
	const [heroesInReach, minionsInReach] = [inReach(heroes), inReach(minions)];
	const isTarget = ({ id }: Unit) => id === tower.target?.id;

	if (tower.target?.provoked && heroesInReach.some(isTarget)) return tower.target;
	const units = minionsInReach.length > 0 ? minionsInReach : heroesInReach;
	if (units.some(isTarget)) return tower.target;

	let nearest: Unit | undefined;
	for (const unit of units) {
		if (nearest && distanceFrom(tower, unit) >= distanceFrom(tower, nearest)) {
			continue;
		}
		nearest = unit;
	}
	return nearest ? { id: nearest.id, provoked: false } : null;
};

/**
 * What a building does in one step. It attacks its target right away if
 * `attacks` is true. A Tower keeps its target until it is dead or out of range,
 * but leaves a Hero for a minion unless the Hero provoked it.
 */
export const actBuilding = (
	building: BuildingState,
	heroes: readonly HeroState[],
	minions: readonly MinionState[],
): { building: BuildingState; attacks: boolean } => {
	if (building.kind !== "tower" || building.health <= 0) {
		return { building, attacks: false };
	}
	const target = chooseTarget(building, heroes, minions);
	const cooldown = Math.max(building.cooldown - 1, 0);
	const attacks = target !== null && cooldown === 0;
	return {
		building: {
			...building,
			target,
			cooldown: attacks ? TOWER_ATTACK_STEPS : cooldown,
		},
		attacks,
	};
};

/**
 * Whom a Tower attacks after what happened in a step. An enemy Hero who hit an
 * allied one becomes its target, if both are in range.
 */
export const nextTarget = (
	tower: BuildingState,
	fighters: readonly Fighter[],
	events: readonly MatchEvent[],
): BuildingState["target"] => {
	if (tower.kind !== "tower" || tower.health <= 0) return null;
	const alive = (id: number) =>
		fighters.find((fighter) => fighter.id === id && fighter.health > 0);
	const target = tower.target && alive(tower.target.id) ? tower.target : null;
	if (target?.provoked) return target;

	for (const event of events) {
		if (event.type !== "hero-hit") continue;
		// The victim may have died of it.
		const victim = fighters.find(({ id }) => id === event.heroId);
		const attacker = alive(event.attackerId);
		if (
			victim &&
			attacker &&
			"heroClass" in victim &&
			"heroClass" in attacker &&
			victim.team === tower.team &&
			isInRange(tower, victim) &&
			isInRange(tower, attacker)
		) {
			return { id: attacker.id, provoked: true };
		}
	}
	return target;
};
