import {
	ABILITY_KEYS,
	abilitiesOf,
	cooldownSteps,
	moveDash,
} from "./abilities";
import { balance } from "./balance";
import {
	type BuildingPlaces,
	actBuilding,
	isProtected,
	nextTarget,
	placeBuildings,
	withBuildings,
} from "./buildings";
import {
	type Fighter,
	areaTargets,
	flyShot,
	isInBase,
	radians,
	swingTargets,
} from "./combat";
import {
	damageFactor,
	damageReduction,
	hasEffect,
	nextEffects,
	slow,
	speedFactor,
	stun,
} from "./effects";
import { FIRST_GEAR, bootsFactor, buyGear, maxHealth, weaponFactor } from "./gear";
import { goldEarned } from "./gold";
import { createMinionRules, isWaveStep, minionDamage } from "./minions";
import { nextRandom } from "./random";
import { resultOf } from "./result";
import type {
	Ability,
	BuildingState,
	Effect,
	GearSlot,
	HeroClass,
	HeroInput,
	HeroInputs,
	HeroState,
	MatchEvent,
	MatchState,
	MinionState,
	ShotKind,
	ShotState,
	Team,
} from "./state";
import { STEPS_PER_SECOND } from "./time";
import { type Point, type Rect, type TileGrid, moveBox } from "./tileGrid";

export { STEPS_PER_SECOND };

/** Everything about a map that the rules need. It never changes in a match. */
export type MatchMap = {
	grid: TileGrid;
	/** `spawns` are positions for a Hero, one for each of a team's three. */
	teams: Record<Team, { base: Rect; spawns: readonly Point[] }>;
	/**
	 * The way along the lane for a Hero or minion, from the Blue Core to the Red
	 * one. Red's own way is the same line backwards. A map with an empty lane has
	 * no minions.
	 */
	lane: readonly Point[];
	/** A map without buildings has none to win by, only the time. */
	buildings: BuildingPlaces | null;
};

export type MatchSetup = {
	seed: number;
	heroes: readonly {
		id: number;
		team: Team;
		heroClass: HeroClass;
		x: number;
		y: number;
	}[];
};

export type Simulation = {
	start: (setup: MatchSetup) => MatchState;
	/**
	 * Moves a match on by one step. It leaves the given state as it was. After
	 * the end of the match, nothing happens any more.
	 */
	step: (
		state: MatchState,
		inputs: HeroInputs,
	) => { state: MatchState; events: MatchEvent[] };
	/**
	 * Moves only one Hero on by one step, by the same rules, among `others` who
	 * stand still. It tells what the Hero does, but nothing that anyone does to
	 * it or that it does to anyone: no hits, no healing, no gold, and no return
	 * from the dead.
	 */
	stepHero: (
		hero: HeroState,
		input: HeroInput,
		others: Pick<MatchState, "heroes" | "minions">,
	) => { hero: HeroState; events: MatchEvent[] };
};

/** How many steps pass between the starts of two attacks. */
export const attackSteps = (heroClass: HeroClass) =>
	Math.round(balance[heroClass].attackTime * STEPS_PER_SECOND);

/**
 * How many steps into an attack it hits or shoots. Rounded down, because a
 * click has already waited for a step to begin.
 */
export const HIT_STEPS = Math.floor(balance.hero.hitDelay * STEPS_PER_SECOND);

/** How many steps a Hero who dies in the given step stays dead. */
export const respawnSteps = (step: number) => {
	const { atStart, atEnd } = balance.hero.respawnTime;
	const matchDone = Math.min(step / STEPS_PER_SECOND / balance.match.length, 1);
	return Math.round((atStart + (atEnd - atStart) * matchDone) * STEPS_PER_SECOND);
};

/** What each class shoots. A Knight swings instead, and ranged minions shoot orbs. */
const SHOT_KINDS = { archer: "arrow", mage: "bolt" } as const;

/** Every kind of shot follows the same rules, with its own numbers. */
const SHOTS: Record<
	ShotKind,
	{ speed: number; startDistance: number; range: number }
> = {
	arrow: { ...balance.arrow, range: balance.archer.range },
	bolt: { ...balance.bolt, range: balance.mage.range },
	fireball: { ...balance.fireball, range: balance.mage.fireball.range },
	orb: { ...balance.orb, range: balance.minion.ranged.range },
};

const DOWN = Math.PI / 2;

const moveHero = (
	grid: TileGrid,
	hero: Point,
	{ moveX, moveY }: HeroInput,
	speed: number,
): Point => {
	const length = Math.hypot(moveX, moveY);
	if (length === 0) return { x: hero.x, y: hero.y };
	// Dividing by the length keeps a diagonal as fast as a straight line.
	const distance = speed / STEPS_PER_SECOND / length;
	return moveBox(grid, hero, balance.hero.body, {
		x: moveX * distance,
		y: moveY * distance,
	});
};

/** The attack a Hero is busy with after one more step, if any. */
const nextAttack = (hero: HeroState, input: HeroInput): HeroState["attack"] => {
	const elapsed = (hero.attack?.elapsed ?? 0) + 1;
	if (hero.attack && elapsed < attackSteps(hero.heroClass)) {
		return { ...hero.attack, elapsed };
	}
	return input.buttons.attack
		? { elapsed: 0, aim: input.aim, ability: null }
		: null;
};

const nextCooldowns = ({ cooldowns }: HeroState): HeroState["cooldowns"] => ({
	q: Math.max(cooldowns.q - 1, 0),
	e: Math.max(cooldowns.e - 1, 0),
});

/** What a Hero did in a step, for what comes after everyone has moved. */
type HeroAct = {
	hero: HeroState;
	used: readonly Ability[];
	/** The enemy Hero that its Charge ran into. */
	reached: number | null;
	/** The enemy minions that its Charge touched for the first time. */
	ranInto: readonly number[];
};

/**
 * What a living Hero does in one step. `heroes` and `minions` are everyone as
 * they were before it.
 */
const actHero = (
	grid: TileGrid,
	hero: HeroState,
	input: HeroInput,
	{ heroes, minions }: Pick<MatchState, "heroes" | "minions">,
): HeroAct => {
	const cooldowns = nextCooldowns(hero);
	const effects = nextEffects(hero);
	if (hasEffect(hero, "stun")) {
		const stunned = { moving: false, attack: null, dash: null };
		return {
			hero: { ...hero, ...stunned, cooldowns, effects },
			used: [],
			reached: null,
			ranInto: [],
		};
	}

	// No two abilities of a class get in each other's way, so it can use both.
	const keys = ABILITY_KEYS.filter(
		(key) => input.buttons[key] && cooldowns[key] === 0,
	);
	const used = keys.map((key) => abilitiesOf[hero.heroClass][key]);
	const { aim, moveX, moveY } = input;
	let attack = nextAttack(hero, input);
	let { dash } = hero;
	const gained: Effect[] = [];
	for (const ability of used) {
		switch (ability) {
			case "charge":
				dash = { ability, angle: aim, elapsed: 0, passed: [] };
				break;
			case "roll": {
				const walking = moveX !== 0 || moveY !== 0;
				const angle = walking ? Math.atan2(moveY, moveX) : aim;
				dash = { ability, angle, elapsed: 0, passed: [] };
				break;
			}
			case "volley":
			case "fireball":
				attack = { elapsed: 0, aim, ability };
				break;
			case "guard": {
				const { reduction, time } = balance.knight.guard;
				gained.push(damageReduction(reduction, time));
				break;
			}
			case "frost":
				// It only does something to others.
				break;
		}
	}

	const speed =
		balance.hero.speed *
		bootsFactor(hero) *
		(attack ? balance.hero.attackingSpeed : 1) *
		speedFactor(hero);
	const { reached, ranInto, ...moved } = dash
		? moveDash(grid, hero, dash, heroes, minions)
		: {
				...moveHero(grid, hero, input, speed),
				dash: null,
				reached: null,
				ranInto: [],
			};
	return {
		hero: {
			...hero,
			...moved,
			moving: dash !== null || moveX !== 0 || moveY !== 0,
			aim,
			attack,
			cooldowns: {
				...cooldowns,
				...Object.fromEntries(
					keys.map((key) => [
						key,
						cooldownSteps(abilitiesOf[hero.heroClass][key]),
					]),
				),
			},
			effects: [...effects, ...gained],
		},
		used,
		reached,
		ranInto,
	};
};

/** What everyone can see a Hero begin in a step. */
const actEvents = ({ hero, used }: HeroAct): MatchEvent[] => {
	const { id: heroId, attack } = hero;
	return [
		...(attack?.elapsed === 0 && !attack.ability
			? [{ type: "attack-started", heroId } as const]
			: []),
		...used.map((ability) => ({ type: "ability-used", heroId, ability }) as const),
	];
};

type Hit = {
	targetId: number;
	attackerId: number;
	/** Before anything that the target has against damage. */
	damage: number;
	/** What else it does to a Hero or minion who survives it. */
	effect?: Effect;
	/** The health it really took, which is less if there was less left. */
	lost?: number;
};

/**
 * What a step's hits leave of a fighter's health, and which of them were taken.
 * If they were too many, the last one taken is the one that killed.
 */
const takeHits = (fighter: Fighter, hits: readonly Hit[]) => {
	const { id } = fighter;
	let { health } = fighter;
	const factor = "effects" in fighter ? damageFactor(fighter) : 1;
	/** With the damage that is left after the target's own reduction. */
	const taken: Hit[] = [];
	for (const hit of hits) {
		if (health <= 0) break;
		if (hit.targetId !== id) continue;
		const damage = hit.damage * factor;
		hit.lost = Math.min(damage, health);
		taken.push({ ...hit, damage });
		health -= damage;
	}
	return { health: Math.max(health, 0), taken };
};

/** A fighter's effects, with those of the hits it took. */
const withEffectsOf = (
	{ effects }: HeroState | MinionState,
	taken: readonly Hit[],
): readonly Effect[] => [
	...effects,
	...taken.flatMap(({ effect }) => effect ?? []),
];

/** Adds what happened in a step to a Hero's kills, deaths and damage. */
const withScore = (
	hero: HeroState,
	hits: readonly Hit[],
	events: readonly MatchEvent[],
): HeroState => {
	let { kills, deaths, damage } = hero;
	for (const { attackerId, lost = 0 } of hits) {
		if (attackerId === hero.id) damage += lost;
	}
	for (const event of events) {
		if (event.type !== "hero-died") continue;
		if (event.killerId === hero.id) kills++;
		if (event.heroId === hero.id) deaths++;
	}
	return { ...hero, kills, deaths, damage };
};

/** The rules of the game, on one map. The same inputs always end the same. */
export const createSimulation = ({
	grid: ground,
	teams,
	lane,
	buildings: places,
}: MatchMap): Simulation => {
	const grid = withBuildings(ground, places);
	const minionRules = lane.length > 0 ? createMinionRules(grid, lane) : null;

	const respawn = (hero: HeroState, heroes: readonly HeroState[]): HeroState => {
		const { spawns } = teams[hero.team];
		const place = heroes
			.filter(({ team }) => team === hero.team)
			.findIndex(({ id }) => id === hero.id);
		const { x, y } = spawns[place % spawns.length] ?? hero;
		return { ...hero, x, y, health: maxHealth(hero), death: null };
	};

	/** Buys what the Hero asks for, if it can. */
	const shop = (
		hero: HeroState,
		slot: GearSlot | undefined,
		events: MatchEvent[],
	): HeroState => {
		const bought = slot && buyGear(hero, slot, teams[hero.team].base);
		if (!bought) return hero;
		const tier = bought.gear[slot];
		events.push({ type: "gear-bought", heroId: hero.id, slot, tier });
		return bought;
	};

	/** Takes the hits of one step, then heals whoever is alive and in base. */
	const settleHealth = (
		hero: HeroState,
		hits: readonly Hit[],
		step: number,
		events: MatchEvent[],
	): HeroState => {
		if (hero.death) return hero;
		let { health, taken } = takeHits(hero, hits);
		for (const { attackerId, damage } of taken) {
			events.push({ type: "hero-hit", heroId: hero.id, attackerId, damage });
		}
		const last = taken.at(-1);
		if (health === 0 && last) {
			events.push({
				type: "hero-died",
				heroId: hero.id,
				killerId: last.attackerId,
			});
			return {
				...hero,
				moving: false,
				attack: null,
				dash: null,
				effects: [],
				health: 0,
				death: { elapsed: 0, duration: respawnSteps(step) },
			};
		}
		const full = maxHealth(hero);
		if (health < full && isInBase(hero, teams[hero.team].base)) {
			const healed = (full * balance.hero.healing) / STEPS_PER_SECOND;
			health = Math.min(health + healed, full);
		}
		return { ...hero, health, effects: withEffectsOf(hero, taken) };
	};

	/** The minion after the hits of one step, or nothing if it died. */
	const settleMinion = (
		minion: MinionState,
		hits: readonly Hit[],
		events: MatchEvent[],
	): MinionState[] => {
		const { health, taken } = takeHits(minion, hits);
		for (const { attackerId, damage } of taken) {
			events.push({ type: "minion-hit", minionId: minion.id, attackerId, damage });
		}
		const last = taken.at(-1);
		if (health > 0 || !last) {
			return [{ ...minion, health, effects: withEffectsOf(minion, taken) }];
		}
		events.push({
			type: "minion-died",
			minionId: minion.id,
			killerId: last.attackerId,
		});
		return [];
	};

	/** The building after the hits of one step. Nothing hurts a protected one. */
	const settleBuilding = (
		building: BuildingState,
		hits: readonly Hit[],
		events: MatchEvent[],
	): BuildingState => {
		const { id: buildingId } = building;
		const { health, taken } = takeHits(building, hits);
		for (const { attackerId, damage } of taken) {
			events.push({ type: "building-hit", buildingId, attackerId, damage });
		}
		const last = taken.at(-1);
		if (health === 0 && last) {
			const killerId = last.attackerId;
			events.push({ type: "building-destroyed", buildingId, killerId });
		}
		return { ...building, health };
	};

	/** The buildings' ids follow the Heroes', and the minions' follow both. */
	const start = ({ seed, heroes }: MatchSetup): MatchState => {
		const firstId = Math.max(0, ...heroes.map(({ id }) => id)) + 1;
		const buildings = placeBuildings(places, firstId);
		return {
			step: 0,
			random: seed | 0,
			nextShotId: 1,
			nextMinionId: firstId + buildings.length,
			heroes: heroes.map(({ id, heroClass, team, x, y }) => ({
				id,
				heroClass,
				team,
				x,
				y,
				moving: false,
				aim: DOWN,
				attack: null,
				dash: null,
				cooldowns: { q: 0, e: 0 },
				effects: [],
				health: maxHealth({ heroClass, gear: FIRST_GEAR }),
				death: null,
				gold: 0,
				gear: FIRST_GEAR,
				kills: 0,
				deaths: 0,
				damage: 0,
			})),
			minions: [],
			shots: [],
			buildings,
			result: null,
		};
	};

	return {
		start,

		stepHero: (hero, input, others) => {
			if (hero.death) {
				const { elapsed, duration } = hero.death;
				const death = { duration, elapsed: Math.min(elapsed + 1, duration - 1) };
				return {
					hero: { ...hero, cooldowns: nextCooldowns(hero), death },
					events: [],
				};
			}
			const act = actHero(grid, hero, input, others);
			return { hero: act.hero, events: actEvents(act) };
		},

		step: (state, inputs) => {
			if (state.result) return { state, events: [] };
			const step = state.step + 1;
			const events: MatchEvent[] = [];
			let { nextShotId, nextMinionId } = state;
			const generator = { random: state.random };

			// First everyone moves, so the order of the Heroes makes no difference.
			// Minions go by where the others were before the step, for that reason.
			const heroActs = state.heroes.map((hero): HeroAct => {
				if (hero.death) {
					const waiting = { ...hero, cooldowns: nextCooldowns(hero) };
					const elapsed = hero.death.elapsed + 1;
					const isBack = elapsed >= hero.death.duration;
					if (isBack) events.push({ type: "hero-respawned", heroId: hero.id });
					return {
						hero: isBack
							? respawn(waiting, state.heroes)
							: { ...waiting, death: { ...hero.death, elapsed } },
						used: [],
						reached: null,
						ranInto: [],
					};
				}

				const input: HeroInput = inputs[hero.id] ?? {
					moveX: 0,
					moveY: 0,
					aim: hero.aim,
					buttons: { attack: false, q: false, e: false },
				};
				const act = actHero(grid, hero, input, state);
				events.push(...actEvents(act));
				return act;
			});
			const heroes = heroActs.map(({ hero }) => hero);

			const open = state.buildings.filter(
				(building) => !isProtected(building, state.buildings),
			);
			const before = [...state.heroes, ...state.minions, ...open];
			const acts =
				minionRules && state.minions.map((minion) => minionRules.act(minion, before));
			const minions = acts?.map(({ minion }) => minion) ?? [];
			if (minionRules && isWaveStep(step)) {
				const wave = minionRules.wave(step, minions, nextMinionId, () =>
					nextRandom(generator),
				);
				nextMinionId += wave.length;
				minions.push(...wave);
			}
			const towers = state.buildings.map((building) =>
				actBuilding(building, heroes, minions),
			);
			const buildings = towers.map(({ building }) => building);
			const fighters = [...heroes, ...minions, ...buildings];

			// Then they all hit at once, so two Heroes can kill each other.
			const hits: Hit[] = [];
			const shots: ShotState[] = [];
			const fly = (shot: ShotState, distance: number) => {
				const { range } = SHOTS[shot.kind];
				const flight = flyShot(grid, fighters, shot, distance, range);
				if (!flight.ended) shots.push(flight.shot);
				const { attackerId, damage } = shot;
				if (shot.kind === "fireball" && flight.ended) {
					const { x, y } = flight.shot;
					const shotId = shot.id;
					events.push({ type: "fireball-exploded", attackerId, shotId, x, y });
					const { radius } = balance.mage.fireball;
					for (const { id } of areaTargets({ x, y }, radius, shot.team, fighters)) {
						hits.push({ targetId: id, attackerId, damage });
					}
				} else if (flight.hit) {
					hits.push({ targetId: flight.hit.id, attackerId, damage });
				}
			};
			const shoot = (
				kind: ShotKind,
				{ id: attackerId, team, x, y }: HeroState | MinionState,
				angle: number,
				damage: number,
			) => {
				const id = nextShotId++;
				events.push({ type: "shot-fired", attackerId, shotId: id });
				fly(
					{ id, kind, attackerId, team, damage, x, y, angle, travelled: 0 },
					SHOTS[kind].startDistance,
				);
			};
			for (const shot of state.shots) {
				fly(shot, SHOTS[shot.kind].speed / STEPS_PER_SECOND);
			}
			for (const { hero, used, reached, ranInto } of heroActs) {
				const attackerId = hero.id;
				const factor = weaponFactor(hero);
				if (reached !== null) {
					const { stun: time } = balance.knight.charge;
					const damage = balance.knight.charge.damage * factor;
					hits.push({ targetId: reached, attackerId, damage, effect: stun(time) });
				}
				for (const targetId of ranInto) {
					const damage = balance.knight.charge.damage * factor;
					hits.push({ targetId, attackerId, damage });
				}
				if (used.includes("frost")) {
					const { radius, slow: amount, time } = balance.mage.frost;
					const damage = balance.mage.frost.damage * factor;
					for (const { id } of areaTargets(hero, radius, hero.team, fighters)) {
						const effect = slow(amount, time);
						hits.push({ targetId: id, attackerId, damage, effect });
					}
				}

				if (hero.attack?.elapsed !== HIT_STEPS) continue;
				const { aim, ability } = hero.attack;
				if (ability === "volley") {
					const { arrows, arc, damage } = balance.archer.volley;
					for (let arrow = 0; arrow < arrows; arrow++) {
						const side = arrow / (arrows - 1) - 0.5;
						shoot("arrow", hero, aim + radians(arc * side), damage * factor);
					}
					continue;
				}
				if (ability === "fireball") {
					shoot("fireball", hero, aim, balance.mage.fireball.damage * factor);
					continue;
				}
				const damage = balance[hero.heroClass].damage * factor;
				if (hero.heroClass === "knight") {
					for (const { id } of swingTargets(hero, aim, fighters)) {
						hits.push({ targetId: id, attackerId, damage });
					}
					continue;
				}
				shoot(SHOT_KINDS[hero.heroClass], hero, aim, damage);
			}
			for (const { minion, target } of acts ?? []) {
				if (!target) continue;
				const damage = minionDamage(minion);
				if (minion.kind === "ranged") {
					shoot("orb", minion, minion.aim, damage);
				} else {
					hits.push({ targetId: target.id, attackerId: minion.id, damage });
				}
			}

			for (const { building, attacks } of towers) {
				if (!building.target || !attacks) continue;
				const { damage } = balance.tower;
				const { id: attackerId, target } = building;
				hits.push({ targetId: target.id, attackerId, damage });
			}

			const openIds = new Set(open.map(({ id }) => id));
			const heroesAfter = heroes.map((hero) =>
				settleHealth(hero, hits, step, events),
			);
			const minionsAfter = minions.flatMap((minion) =>
				settleMinion(minion, hits, events),
			);
			const buildingsAfter = buildings.map((building) =>
				openIds.has(building.id)
					? settleBuilding(building, hits, events)
					: building,
			);

			const scored = heroesAfter.map((hero) => withScore(hero, hits, events));
			// Everyone who fought in this step, also those who died in it.
			const scene = { heroes: scored, minions, buildings };
			const paid = scored
				.map((hero) => ({
					...hero,
					gold: hero.gold + goldEarned(hero, step, scene, events),
				}))
				.map((hero) => shop(hero, inputs[hero.id]?.buy, events));
			const everyone = [...paid, ...minionsAfter];
			const settled = buildingsAfter.map((building) => ({
				...building,
				target: nextTarget(building, everyone, events),
			}));
			const result = resultOf(step, paid, settled);
			if (result) events.push({ type: "match-ended", result });

			return {
				state: {
					...state,
					step,
					random: generator.random,
					nextShotId,
					nextMinionId,
					heroes: paid,
					minions: minionsAfter,
					shots,
					buildings: settled,
					result,
				},
				events,
			};
		},
	};
};
