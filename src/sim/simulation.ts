import { balance } from "./balance";
import { flyShot, isInBase, swingTargets } from "./combat";
import type {
	HeroClass,
	HeroInput,
	HeroInputs,
	HeroState,
	MatchEvent,
	MatchState,
	ShotKind,
	ShotState,
	Team,
} from "./state";
import { type Point, type Rect, type TileGrid, moveBox } from "./tileGrid";

export const STEPS_PER_SECOND = 30;

/** Everything about a map that the rules need. It never changes in a match. */
export type MatchMap = {
	grid: TileGrid;
	/** `spawns` are positions for a Hero, one for each of a team's three. */
	teams: Record<Team, { base: Rect; spawns: readonly Point[] }>;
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

/** What each class shoots. A Knight swings instead. */
const SHOT_KINDS = { archer: "arrow", mage: "bolt" } as const;

/** Every kind of shot follows the same rules, with its own numbers. */
const SHOTS: Record<
	ShotKind,
	{ speed: number; startDistance: number; range: number; damage: number }
> = {
	arrow: {
		...balance.arrow,
		range: balance.archer.range,
		damage: balance.archer.damage,
	},
	bolt: {
		...balance.bolt,
		range: balance.mage.range,
		damage: balance.mage.damage,
	},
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

type Hit = { heroId: number; attackerId: number; damage: number };

/** The rules of the game, on one map. The same inputs always end the same. */
export const createSimulation = ({ grid, teams }: MatchMap): Simulation => {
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
		let { health } = hero;
		for (const hit of hits) {
			if (hit.heroId !== hero.id) continue;
			events.push({ type: "hero-hit", ...hit });
			health -= hit.damage;
			if (health > 0) continue;
			events.push({
				type: "hero-died",
				heroId: hero.id,
				killerId: hit.attackerId,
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

	return {
		start: ({ seed, heroes }) => ({
			step: 0,
			random: seed | 0,
			nextShotId: 1,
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
			shots: [],
		}),

		step: (state, inputs) => {
			const step = state.step + 1;
			const events: MatchEvent[] = [];
			let { nextShotId } = state;

			// First everyone moves, so the order of the Heroes makes no difference.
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

			// Then they all hit at once, so two Heroes can kill each other.
			const hits: Hit[] = [];
			const shots: ShotState[] = [];
			const fly = (shot: ShotState, distance: number) => {
				const { range, damage } = SHOTS[shot.kind];
				const flight = flyShot(grid, heroes, shot, distance, range);
				if (!flight.ended) shots.push(flight.shot);
				if (flight.hit) {
					const { id } = flight.hit;
					hits.push({ heroId: id, attackerId: shot.heroId, damage });
				}
			};
			for (const shot of state.shots) {
				fly(shot, SHOTS[shot.kind].speed / STEPS_PER_SECOND);
			}
			for (const hero of heroes) {
				if (hero.attack?.elapsed !== HIT_STEPS) continue;
				const { aim } = hero.attack;
				if (hero.heroClass === "knight") {
					for (const { id } of swingTargets(hero, aim, heroes)) {
						const { damage } = balance.knight;
						hits.push({ heroId: id, attackerId: hero.id, damage });
					}
					continue;
				}
				const { id: heroId, team, x, y } = hero;
				const kind = SHOT_KINDS[hero.heroClass];
				const shotId = nextShotId++;
				events.push({ type: "shot-fired", heroId, shotId });
				fly(
					{ id: shotId, kind, heroId, team, x, y, angle: aim, travelled: 0 },
					SHOTS[kind].startDistance,
				);
			}

			return {
				state: {
					...state,
					step,
					nextShotId,
					heroes: heroes.map((hero) => settleHealth(hero, hits, step, events)),
					shots,
				},
				events,
			};
		},
	};
};
