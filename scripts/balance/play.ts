import { readFileSync } from "node:fs";
import { join } from "node:path";
import { balance } from "../../src/sim/balance.ts";
import { createBotMatches } from "../../src/sim/botMatch.ts";
import { type Difficulty, createBots } from "../../src/sim/bots.ts";
import { GEAR_SLOTS, maxHealth } from "../../src/sim/gear.ts";
import { createRandom } from "../../src/sim/random.ts";
import { type MatchMap, createSimulation } from "../../src/sim/simulation.ts";
import type {
	BuildingKind,
	HeroClass,
	HeroInput,
	HeroState,
	MatchResult,
	MatchState,
	Team,
	Tier,
} from "../../src/sim/state.ts";
import { type TiledMap, laneMapFromTiled } from "../../src/sim/tiledMap.ts";
import { STEPS_PER_SECOND } from "../../src/sim/time.ts";

/** When a match is far enough to count the upgrades, in seconds. */
const GEAR_TIME = 600;

/** What a report keeps of one match. */
export type MatchRecord = {
	level: Difficulty;
	seed: number;
	/** How long it was. */
	seconds: number;
	result: MatchResult;
	/** What was left of every building at the end. */
	buildings: { team: Team; kind: BuildingKind; health: number }[];
	heroes: {
		team: Team;
		heroClass: HeroClass;
		damage: number;
		deaths: number;
		/**
		 * At 10:00, as parts of the price of all upgrades: all the gold it had
		 * earned by then, and what it had spent. Null if the match was over.
		 */
		upgrades: { afforded: number; bought: number } | null;
	}[];
};

const sum = (numbers: readonly number[]) =>
	numbers.reduce((total, number) => total + number, 0);

const upgradesOf = ({ gold, gear }: HeroState) => {
	const { prices } = balance.gear;
	const spent = sum(GEAR_SLOTS.map((slot) => sum(prices.slice(0, gear[slot]))));
	const all = sum(prices) * GEAR_SLOTS.length;
	return { afforded: (gold + spent) / all, bought: spent / all };
};

const readMap = () => {
	const file = join(import.meta.dirname, "../../public/assets/lane-map.json");
	return laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);
};

/** Prepares whole matches between six bots, on the map that ships. */
export const createMatches = (map: MatchMap = readMap()) => {
	const matches = createBotMatches(map);
	return (level: Difficulty, seed: number): MatchRecord => {
		const upgrades = new Map<number, ReturnType<typeof upgradesOf>>();
		const end = matches.play({
			seed,
			levels: { blue: level, red: level },
			onStep: ({ after }) => {
				if (after.step !== GEAR_TIME * STEPS_PER_SECOND) return;
				for (const hero of after.heroes) upgrades.set(hero.id, upgradesOf(hero));
			},
		});
		if (!end.result) throw new Error("The match has no result");
		return {
			level,
			seed,
			seconds: end.step / STEPS_PER_SECOND,
			result: end.result,
			buildings: end.buildings.map(({ team, kind, health }) => ({
				team,
				kind,
				health,
			})),
			heroes: end.heroes.map(({ id, team, heroClass, damage, deaths }) => ({
				team,
				heroClass,
				damage,
				deaths,
				upgrades: upgrades.get(id) ?? null,
			})),
		};
	};
};

/** Which classes meet in a fight, and with which tier in every slot. */
export type Pairing = { classes: readonly [HeroClass, HeroClass]; tier: Tier };

/** What a report keeps of one fight between two Heroes. */
export type FightRecord = Pairing & {
	level: Difficulty;
	seed: number;
	/** From the first damage to the first death, or null if nobody died. */
	seconds: number | null;
	/** Which of the two classes was left, or null for both or neither. */
	winner: 0 | 1 | null;
};

/** An open field of 60×40 tiles with nothing on it but a short lane. */
const FIELD = { width: 60, height: 40, tileSize: 32 };
const MIDDLE = { x: 960, y: 640 };
/** Bots don't go far beyond their wave, but this lane is short enough. */
const LANE = 300;
/** Out of everyone's range, so that neither starts with an advantage. */
const APART = 400;
/** Nobody waits longer than this for a fight to end, in seconds. */
const PATIENCE = 60;

/** Prepares fights between two bots, on an open field without a wave or base. */
export const createFights = () => {
	const nowhere = { x: -1000, y: -1000, width: 1, height: 1 };
	const field: MatchMap = {
		grid: {
			...FIELD,
			solid: Array.from({ length: FIELD.width * FIELD.height }, () => false),
		},
		lane: [
			{ x: MIDDLE.x - LANE / 2, y: MIDDLE.y },
			{ x: MIDDLE.x + LANE / 2, y: MIDDLE.y },
		],
		teams: {
			blue: { base: nowhere, spawns: [MIDDLE] },
			red: { base: nowhere, spawns: [MIDDLE] },
		},
		buildings: null,
	};
	const bots = createBots(field);
	// Without the lane, no minions come.
	const simulation = createSimulation({ ...field, lane: [] });

	return (
		{ classes, tier }: Pairing,
		level: Difficulty,
		seed: number,
	): FightRecord => {
		const rng = createRandom(seed);
		// Each class is on each side in half of the fights.
		const teams: Team[] = seed % 2 === 0 ? ["blue", "red"] : ["red", "blue"];
		const start = simulation.start({
			seed,
			heroes: classes.map((heroClass, id) => {
				const team = teams[id] ?? "blue";
				const side = team === "blue" ? -1 : 1;
				const x = MIDDLE.x + (side * APART) / 2;
				return { id, team, heroClass, x, y: MIDDLE.y };
			}),
		});
		const gear = { weapon: tier, armour: tier, boots: tier };
		let state: MatchState = {
			...start,
			heroes: start.heroes.map((hero) => ({
				...hero,
				gear,
				health: maxHealth({ ...hero, gear }),
			})),
		};

		let firstHit: number | null = null;
		while (state.step < PATIENCE * STEPS_PER_SECOND) {
			const inputs: Record<number, HeroInput> = {};
			for (const { id } of state.heroes) {
				// A bot runs home when it is weak. To see how long a fight takes
				// that both see through, it never learns how weak it is.
				const heroes = state.heroes.map((hero) => {
					const least = maxHealth(hero) * (balance.bot.retreatHealth + 0.01);
					return hero.id === id && !hero.death
						? { ...hero, health: Math.max(hero.health, least) }
						: hero;
				});
				inputs[id] = bots.chooseInput({ ...state, heroes }, id, level, rng);
			}
			const { state: after, events } = simulation.step(state, inputs);
			state = after;
			if (events.some(({ type }) => type === "hero-hit")) firstHit ??= state.step;
			const alive = state.heroes.filter(({ death }) => !death);
			if (alive.length === 2 || firstHit === null) continue;
			const winner = alive[0]?.id;
			return {
				classes,
				tier,
				level,
				seed,
				seconds: (state.step - firstHit) / STEPS_PER_SECOND,
				winner: winner === 0 || winner === 1 ? winner : null,
			};
		}
		return { classes, tier, level, seed, seconds: null, winner: null };
	};
};
