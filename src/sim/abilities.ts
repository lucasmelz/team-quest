import { balance } from "./balance";
import { distanceToArea, isEnemy } from "./combat";
import type {
	Ability,
	AbilityKey,
	DashAbility,
	HeroClass,
	HeroState,
	MinionState,
} from "./state";
import { STEPS_PER_SECOND } from "./time";
import {
	type Box,
	type Point,
	type TileGrid,
	boxDistanceToWall,
	moveBox,
} from "./tileGrid";

export const ABILITY_KEYS = ["q", "e"] as const satisfies readonly AbilityKey[];

export const abilitiesOf: Record<HeroClass, Record<AbilityKey, Ability>> = {
	knight: { q: "charge", e: "guard" },
	archer: { q: "volley", e: "roll" },
	mage: { q: "fireball", e: "frost" },
};

const DASHES = { charge: balance.knight.charge, roll: balance.archer.roll };
const ABILITIES: Record<Ability, { cooldown: number }> = {
	...DASHES,
	guard: balance.knight.guard,
	volley: balance.archer.volley,
	fireball: balance.mage.fireball,
	frost: balance.mage.frost,
};

/** How many steps pass between two uses of an ability. */
export const cooldownSteps = (ability: Ability) =>
	Math.round(ABILITIES[ability].cooldown * STEPS_PER_SECOND);

export const dashSteps = (ability: DashAbility) =>
	Math.round(DASHES[ability].time * STEPS_PER_SECOND);

/** How far a Hero can dash until its body touches another fighter's. */
const distanceToBody = (
	from: Point,
	angle: number,
	{ x, y }: Point,
	body: Box,
) => {
	const ahead =
		(x - from.x) * Math.cos(angle) + (y - from.y) * Math.sin(angle);
	// Whoever is behind doesn't hold a Hero back, even if the bodies overlap.
	if (ahead < 0) return Infinity;
	const { left, right, top, bottom } = balance.hero.body;
	return distanceToArea(from, angle, {
		left: x + body.left - right,
		right: x + body.right - left,
		top: y + body.top - bottom,
		bottom: y + body.bottom - top,
	});
};

/**
 * Moves a dashing Hero on by one step. The dash ends after its distance or at a
 * wall. A Charge also ends at the first enemy Hero, who is then `reached`, and
 * `ranInto` is every enemy minion that it touches for the first time. `heroes`
 * and `minions` are everyone as they were before the step.
 */
export const moveDash = (
	grid: TileGrid,
	hero: HeroState,
	dash: NonNullable<HeroState["dash"]>,
	heroes: readonly HeroState[],
	minions: readonly MinionState[],
): Point & {
	dash: HeroState["dash"];
	reached: number | null;
	ranInto: readonly number[];
} => {
	const { ability, angle } = dash;
	const { body } = balance.hero;
	const steps = dashSteps(ability);
	const elapsed = dash.elapsed + 1;
	const stride = DASHES[ability].distance / steps;
	const free = boxDistanceToWall(grid, hero, body, angle, stride);

	let distance = free;
	let reached: number | null = null;
	if (ability === "charge") {
		for (const other of heroes) {
			if (!isEnemy(other, hero.team)) continue;
			const away = distanceToBody(hero, angle, other, body);
			if (away < distance || (away === distance && reached === null)) {
				distance = away;
				reached = other.id;
			}
		}
	}

	const ranInto =
		ability === "charge"
			? minions
					.filter(
						(minion) =>
							isEnemy(minion, hero.team) &&
							!dash.passed.includes(minion.id) &&
							distanceToBody(hero, angle, minion, balance.minion.body) <=
								distance,
					)
					.map(({ id }) => id)
			: [];

	const ended = reached !== null || free < stride || elapsed >= steps;
	return {
		...moveBox(grid, hero, body, {
			x: Math.cos(angle) * distance,
			y: Math.sin(angle) * distance,
		}),
		dash: ended
			? null
			: { ...dash, elapsed, passed: [...dash.passed, ...ranInto] },
		reached,
		ranInto,
	};
};
