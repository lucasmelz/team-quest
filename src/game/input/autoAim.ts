import { balance } from "../../sim/balance";
import { isProtected, withBuildings } from "../../sim/buildings";
import {
	type Fighter,
	aimPoint,
	isBuilding,
	isEnemy,
	isInSight,
} from "../../sim/combat";
import type { MatchMap } from "../../sim/simulation";
import type { Ability, HeroClass, HeroState, MatchState } from "../../sim/state";

/** Whom something can be aimed at, from where the Hero stands. */
export type Reach = {
	range: number;
	/** Leaves out minions and buildings. */
	onlyHeroes?: boolean;
};

export const attackReach = (heroClass: HeroClass): Reach => ({
	range: balance[heroClass].range,
});

/** The abilities that need an aim. */
export const abilityReach = {
	// The Knight dashes through minions.
	charge: { range: balance.knight.charge.distance, onlyHeroes: true },
	volley: { range: balance.archer.range },
	fireball: { range: balance.mage.fireball.range },
} as const satisfies Partial<Record<Ability, Reach>>;
export type AimedAbility = keyof typeof abilityReach;

/** The others happen around the Hero, or go where it walks. */
export const isAimed = (ability: Ability): ability is AimedAbility =>
	ability in abilityReach;

/** An enemy, and the direction to it. */
export type Target = { fighter: Fighter; angle: number };

/** Finds whom a player most likely means, on one map. */
export const createAutoAim = ({
	grid: ground,
	buildings: places,
}: Pick<MatchMap, "grid" | "buildings">) => {
	const grid = withBuildings(ground, places);

	/** The nearest enemy that the Hero can hit from here, if there is one. */
	return (
		hero: HeroState,
		{ heroes, minions, buildings }: MatchState,
		{ range, onlyHeroes = false }: Reach,
	): Target | null => {
		const fighters: readonly Fighter[] = onlyHeroes
			? heroes
			: [...heroes, ...minions, ...buildings];
		const nearest = fighters
			.filter(
				(fighter) =>
					isEnemy(fighter, hero.team) &&
					!(isBuilding(fighter) && isProtected(fighter, buildings)),
			)
			.map((fighter) => {
				const { x, y } = aimPoint(fighter, hero);
				const [toX, toY] = [x - hero.x, y - hero.y];
				return {
					fighter,
					angle: Math.atan2(toY, toX),
					distance: Math.hypot(toX, toY),
				};
			})
			.filter(({ distance }) => distance <= range)
			.sort((one, other) => one.distance - other.distance)
			.find(({ fighter }) => isInSight(grid, hero, fighter));
		return nearest
			? { fighter: nearest.fighter, angle: nearest.angle }
			: null;
	};
};
export type AutoAim = ReturnType<typeof createAutoAim>;
