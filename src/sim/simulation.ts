import { balance } from "./balance";
import { type Fighter, flyShot, isInBase, swingTargets } from "./combat";
import { createMinionRules, isWaveStep, minionDamage } from "./minions";
import { nextRandom } from "./random";
import type {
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
	/** Moves a match on by one step. It leaves the given state as it was. */
	step: (
		state: MatchState,
		inputs: HeroInputs,
	) => { state: MatchState; events: MatchEvent[] };
};

/** How many steps pass between the starts of two attacks. */
export const attackSteps = (heroClass: HeroClass) =>
	Math.round(balance[heroClass].attackTime * STEPS_PER_SECOND);

/**
 * How many steps into an attack it hits or shoots. Rounded down, because a
 * click has already waited for a step to begin.
 */
export const HIT_STEPS = Math.floor(balance.hero.hitDelay * STEPS_PER_SECOND);

export const maxHealth = (heroClass: HeroClass) => balance[heroClass].health;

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
	return input.buttons.attack ? { elapsed: 0, aim: input.aim } : null;
};

type Hit = { targetId: number; attackerId: number; damage: number };

/**
 * What a step's hits leave of a fighter's health, and which of them were taken.
 * If they were too many, the last one taken is the one that killed.
 */
const takeHits = ({ id, health }: Fighter, hits: readonly Hit[]) => {
	const taken: Hit[] = [];
	for (const hit of hits) {
		if (health <= 0) break;
		if (hit.targetId !== id) continue;
		taken.push(hit);
		health -= hit.damage;
	}
	return { health: Math.max(health, 0), taken };
};

/** The rules of the game, on one map. The same inputs always end the same. */
export const createSimulation = ({ grid, teams, lane }: MatchMap): Simulation => {
	const minionRules = lane.length > 0 ? createMinionRules(grid, lane) : null;

	const respawn = (hero: HeroState, heroes: readonly HeroState[]): HeroState => {
		const { spawns } = teams[hero.team];
		const place = heroes
			.filter(({ team }) => team === hero.team)
			.findIndex(({ id }) => id === hero.id);
		const { x, y } = spawns[place % spawns.length] ?? hero;
		return { ...hero, x, y, health: maxHealth(hero.heroClass), death: null };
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
				health: 0,
				death: { elapsed: 0, duration: respawnSteps(step) },
			};
		}
		const full = maxHealth(hero.heroClass);
		if (health < full && isInBase(hero, teams[hero.team].base)) {
			const healed = (full * balance.hero.healing) / STEPS_PER_SECOND;
			health = Math.min(health + healed, full);
		}
		return { ...hero, health };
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
		if (health > 0 || !last) return [{ ...minion, health }];
		events.push({
			type: "minion-died",
			minionId: minion.id,
			killerId: last.attackerId,
		});
		return [];
	};

	return {
		start: ({ seed, heroes }) => ({
			step: 0,
			random: seed | 0,
			nextShotId: 1,
			// Apart from the Heroes' ids, so that an attacker's id is enough.
			nextMinionId: Math.max(0, ...heroes.map(({ id }) => id)) + 1,
			heroes: heroes.map(({ id, heroClass, team, x, y }) => ({
				id,
				heroClass,
				team,
				x,
				y,
				moving: false,
				aim: DOWN,
				attack: null,
				health: maxHealth(heroClass),
				death: null,
			})),
			minions: [],
			shots: [],
		}),

		step: (state, inputs) => {
			const step = state.step + 1;
			const events: MatchEvent[] = [];
			let { nextShotId, nextMinionId } = state;
			const generator = { random: state.random };

			// First everyone moves, so the order of the Heroes makes no difference.
			// Minions go by where the others were before the step, for that reason.
			const heroes = state.heroes.map((hero): HeroState => {
				if (hero.death) {
					const elapsed = hero.death.elapsed + 1;
					if (elapsed < hero.death.duration) {
						return { ...hero, death: { ...hero.death, elapsed } };
					}
					events.push({ type: "hero-respawned", heroId: hero.id });
					return respawn(hero, state.heroes);
				}

				const input: HeroInput = inputs[hero.id] ?? {
					moveX: 0,
					moveY: 0,
					aim: hero.aim,
					buttons: { attack: false },
				};
				const attack = nextAttack(hero, input);
				if (attack?.elapsed === 0) {
					events.push({ type: "attack-started", heroId: hero.id });
				}
				const speed =
					balance.hero.speed * (attack ? balance.hero.attackingSpeed : 1);
				return {
					...hero,
					...moveHero(grid, hero, input, speed),
					moving: input.moveX !== 0 || input.moveY !== 0,
					aim: input.aim,
					attack,
				};
			});

			const before = [...state.heroes, ...state.minions];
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
			const fighters = [...heroes, ...minions];

			// Then they all hit at once, so two Heroes can kill each other.
			const hits: Hit[] = [];
			const shots: ShotState[] = [];
			const fly = (shot: ShotState, distance: number) => {
				const { range } = SHOTS[shot.kind];
				const flight = flyShot(grid, fighters, shot, distance, range);
				if (!flight.ended) shots.push(flight.shot);
				if (flight.hit) {
					const { attackerId, damage } = shot;
					hits.push({ targetId: flight.hit.id, attackerId, damage });
				}
			};
			const shoot = (
				kind: ShotKind,
				{ id: attackerId, team, x, y }: Fighter,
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
			for (const hero of heroes) {
				if (hero.attack?.elapsed !== HIT_STEPS) continue;
				const { aim } = hero.attack;
				if (hero.heroClass === "knight") {
					for (const { id } of swingTargets(hero, aim, fighters)) {
						const { damage } = balance.knight;
						hits.push({ targetId: id, attackerId: hero.id, damage });
					}
					continue;
				}
				shoot(SHOT_KINDS[hero.heroClass], hero, aim, balance[hero.heroClass].damage);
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

			return {
				state: {
					...state,
					step,
					random: generator.random,
					nextShotId,
					nextMinionId,
					heroes: heroes.map((hero) => settleHealth(hero, hits, step, events)),
					minions: minions.flatMap((minion) =>
						settleMinion(minion, hits, events),
					),
					shots,
				},
				events,
			};
		},
	};
};
