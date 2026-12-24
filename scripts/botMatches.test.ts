import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { STATE_BYTES } from "../src/online/config.ts";
import { encodeState } from "../src/online/session/stateCodec.ts";
import { balance } from "../src/sim/balance.ts";
import { type BotStep, createBotMatches } from "../src/sim/botMatch.ts";
import { type Difficulty, createBots } from "../src/sim/bots.ts";
import { middleOf, withBuildings } from "../src/sim/buildings.ts";
import { groundBelow } from "../src/sim/combat.ts";
import { hasEffect } from "../src/sim/effects.ts";
import { maxHealth } from "../src/sim/gear.ts";
import { createRandom } from "../src/sim/random.ts";
import { MATCH_STEPS } from "../src/sim/result.ts";
import { SEATS, type Seat, type TeamSize, fillTeams } from "../src/sim/seats.ts";
import {
	STEPS_PER_SECOND,
	createSimulation,
} from "../src/sim/simulation.ts";
import type { HeroState, MatchState, Team } from "../src/sim/state.ts";
import { type Point, isSolid } from "../src/sim/tileGrid.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

// On the map that ships, so that a change made in Tiled is checked too.
const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);
const matches = createBotMatches(map);
const walls = withBuildings(map.grid, map.buildings);
const { tileSize } = map.grid;

const LEVELS = ["easy", "medium", "difficult"] as const;

/** A whole match takes about half a second, but CI may be busy. */
const TIMEOUT = 60_000;

const seconds = (steps: number) => steps / STEPS_PER_SECOND;
const distance = (from: Point, to: Point) =>
	Math.hypot(to.x - from.x, to.y - from.y);
const both = (level: Difficulty) => ({ blue: level, red: level });

/** Measures how long each Hero does something without a break. */
const longest = () => {
	const now = new Map<number, number>();
	let most = 0;
	return {
		count: (id: number, isDoing: boolean) => {
			const steps = isDoing ? (now.get(id) ?? 0) + 1 : 0;
			now.set(id, steps);
			most = Math.max(most, steps);
		},
		seconds: () => seconds(most),
	};
};

/** Whether each Hero is still where it was, give or take `reach`. */
const staying = (reach: number) => {
	const places = new Map<number, Point>();
	return (hero: HeroState) => {
		const place = places.get(hero.id);
		if (place && distance(place, hero) < reach) return true;
		places.set(hero.id, hero);
		return false;
	};
};

/** Anything in a step that the rules don't allow. */
const illegalIn = ({ inputs, after }: BotStep) =>
	after.heroes.flatMap((hero) => {
		const { id, x, y, health } = hero;
		const input = inputs[id];
		const ground = groundBelow({ x, y });
		const isFine =
			input !== undefined &&
			[-1, 0, 1].includes(input.moveX) &&
			[-1, 0, 1].includes(input.moveY) &&
			Number.isFinite(input.aim) &&
			health >= 0 &&
			health <= maxHealth(hero) &&
			!isSolid(
				walls,
				Math.floor(ground.x / tileSize),
				Math.floor(ground.y / tileSize),
			);
		return isFine ? [] : [`${id} in step ${after.step}`];
	});

/** Plays a match and measures everything that the tests below look at. */
const watch = (
	level: Difficulty,
	seed: number,
	seats: readonly Seat[] = SEATS,
) => {
	const illegal: string[] = [];
	/** Walking against a wall, or back and forth. */
	const pacing = longest();
	const pacesAround = staying(16);
	/** Staying in one place with nothing to keep it there. */
	const idling = longest();
	const idlesAround = staying(60);
	/** Being in range of the enemy Tower without minions there. */
	const alone = longest();
	const lastCover = new Map<number, number>();
	const towerHits: { sinceCover: number }[] = [];
	/** Walking for so short that the legs hardly move before they stop again. */
	const walkedFor = new Map<number, number>();
	const strides = { short: 0, all: 0 };
	/** The size of the largest state, as a Host would send it to Guests. */
	let stateBytes = 0;

	const end = matches.play({
		seed,
		levels: both(level),
		seats,
		onStep: (step) => {
			const { before, inputs, after, events } = step;
			illegal.push(...illegalIn(step));
			stateBytes = Math.max(stateBytes, encodeState(1, after).byteLength);
			after.heroes.forEach((hero, index) => {
				const { id, attack, death, health } = hero;
				const was = before.heroes[index];
				const isStunned = was !== undefined && hasEffect(was, "stun");
				const input = inputs[id];
				const wantsToWalk = input?.moveX !== 0 || input.moveY !== 0;
				const isFree = !death && !attack && !isStunned;
				pacing.count(id, pacesAround(hero) && isFree && wantsToWalk);
				const walked = walkedFor.get(id) ?? 0;
				const isBusy = death !== null || attack !== null || hero.dash !== null;
				if (!isBusy && !hero.moving && walked > 0) {
					strides.all++;
					if (walked <= 3) strides.short++;
				}
				walkedFor.set(id, hero.moving && !isBusy ? walked + 1 : 0);
				const isHealing =
					health < maxHealth(hero) * balance.bot.healedHealth;
				idling.count(id, idlesAround(hero) && !death && !isHealing);
			});

			for (const tower of after.buildings) {
				if (tower.kind !== "tower") continue;
				const isInside = (place: Point) =>
					distance(place, middleOf(tower)) <= balance.tower.range;
				const isAttacker = ({ team }: { team: Team }) => team !== tower.team;
				const isCovered = after.minions.some(
					(minion) => isAttacker(minion) && isInside(minion),
				);
				if (isCovered) lastCover.set(tower.id, after.step);
				const heroes = after.heroes.filter(isAttacker);
				for (const hero of heroes) {
					const isAlive = !hero.death && tower.health > 0;
					alone.count(hero.id, isAlive && !isCovered && isInside(hero));
				}
				for (const event of events) {
					if (event.type !== "building-hit") continue;
					const hero = heroes.find(({ id }) => id === event.attackerId);
					// From outside, it was only a shot at someone else that went on.
					if (event.buildingId !== tower.id || !hero || !isInside(hero)) continue;
					const since = after.step - (lastCover.get(tower.id) ?? 0);
					towerHits.push({ sinceCover: seconds(since) });
				}
			}
		},
	});
	return {
		end,
		illegal,
		pacing: pacing.seconds(),
		idling: idling.seconds(),
		alone: alone.seconds(),
		towerHits,
		strides,
		stateBytes,
	};
};

describe.each(LEVELS)("matches between six %s bots", (level) => {
	const watched: ReturnType<typeof watch>[] = [];
	beforeAll(() => {
		watched.push(...[1, 2, 3, 4].map((seed) => watch(level, seed)));
	}, TIMEOUT);

	it("end legally", () => {
		for (const { end, illegal } of watched) {
			expect(illegal).toEqual([]);
			expect(end.result).not.toBeNull();
			expect(end.step).toBeLessThanOrEqual(MATCH_STEPS);
			// Everyone took part.
			for (const { damage } of end.heroes) expect(damage).toBeGreaterThan(500);
		}
	});

	it(
		"go the same way again with the same seed, and another way with another",
		() => {
			// With bots that have never played before.
			const again = createBotMatches(map).play({ seed: 1, levels: both(level) });

			expect(again).toEqual(watched[0]?.end);
			expect(again.heroes).not.toEqual(watched[1]?.end.heroes);
		},
		TIMEOUT,
	);

	it("have only states that are small enough to send to Guests", () => {
		for (const { stateBytes } of watched) {
			expect(stateBytes).toBeGreaterThan(0);
			expect(stateBytes).toBeLessThanOrEqual(STATE_BYTES);
		}
	});

	it("have nobody who gets stuck", () => {
		for (const { pacing, idling } of watched) {
			expect(pacing).toBeLessThan(6);
			// Two waves can hold each other up, but the next one is 25 s away.
			expect(idling).toBeLessThan(45);
		}
	});

	it("have Heroes who walk in long strides, so that their legs move", () => {
		for (const { strides } of watched) {
			expect(strides.all).toBeGreaterThan(50);
			expect(strides.short / strides.all).toBeLessThan(0.15);
		}
	});

	it("have nobody who takes on a Tower without minions", () => {
		const hits = watched.flatMap(({ towerHits }) => towerHits);

		// With minions, they do attack it.
		expect(hits.length).toBeGreaterThan(0);
		// The minions may die while someone attacks, or is on the way out.
		for (const { sinceCover } of hits) expect(sinceCover).toBeLessThan(2);
		for (const { alone } of watched) expect(alone).toBeLessThan(5);
	});
});

describe.each<[TeamSize, Difficulty]>([
	[1, "easy"],
	[1, "medium"],
	[1, "difficult"],
	[2, "easy"],
	[2, "medium"],
	[2, "difficult"],
])("matches between teams of %i", (teamSize, level) => {
	it(
		`end legally between ${level} bots, whatever their classes`,
		() => {
			// Every class plays for each team.
			const taken = [
				[0, 5],
				[1, 3],
				[2, 4],
			];
			for (const [index, seats] of taken.entries()) {
				const heroes = fillTeams(seats, teamSize);
				const { end, illegal, pacing } = watch(level, index + 1, heroes);

				expect(end.heroes).toHaveLength(2 * teamSize);
				expect(illegal).toEqual([]);
				expect(pacing).toBeLessThan(6);
				expect(end.result).not.toBeNull();
				expect(end.step).toBeLessThanOrEqual(MATCH_STEPS);
				for (const { damage } of end.heroes) expect(damage).toBeGreaterThan(500);
			}
		},
		TIMEOUT,
	);
});

describe("levels", () => {
	it.each([
		["medium", "easy"],
		["difficult", "medium"],
	] as const)(
		"make a team on %s beat one on %s clearly more often than not",
		(better, worse) => {
			const winners: string[] = [];
			for (const seed of [1, 2, 3, 4]) {
				for (const team of ["blue", "red"] as const) {
					const levels = { ...both(worse), [team]: better };
					const { result } = matches.play({ seed, levels });
					winners.push(result?.winner === team ? better : `${worse} or nobody`);
				}
			}

			const wins = winners.filter((winner) => winner === better).length;
			expect(winners).toHaveLength(8);
			expect(wins).toBeGreaterThanOrEqual(7);
		},
		TIMEOUT,
	);
});

describe("ways", () => {
	const bots = createBots(map);
	const simulation = createSimulation(map);
	const BOT = 0;

	const alone = (team: Team, place: Point, changes: Partial<HeroState> = {}): MatchState => {
		const heroes = [{ id: BOT, team, heroClass: "knight" as const, ...place }];
		const state = simulation.start({ seed: 1, heroes });
		return {
			...state,
			heroes: state.heroes.map((hero) => ({ ...hero, ...changes })),
		};
	};
	/** Walks until the bot stands still, on a map where no waves come. */
	const walk = (start: MatchState, onStep: (hero: HeroState) => void = () => {}) => {
		const rng = createRandom(1);
		let state = start;
		for (let step = 0; step < 90 * STEPS_PER_SECOND; step++) {
			const input = bots.chooseInput(state, BOT, "difficult", rng);
			// Always just after a wave.
			state = { ...simulation.step({ ...state, step: 1 }, { [BOT]: input }).state };
			state = { ...state, minions: [] };
			const hero = state.heroes[0];
			if (!hero) throw new Error("the bot is gone");
			onStep(hero);
			if (input.moveX === 0 && input.moveY === 0 && !hero.death) return hero;
		}
		return undefined;
	};

	it.each(["blue", "red"] as const)(
		"lead a %s bot from everywhere to its post",
		(team) => {
			const { left, top } = balance.hero.body;
			const lost: string[] = [];
			for (let tile = 0; tile < walls.solid.length; tile += 7) {
				const [column, row] = [tile % walls.width, Math.floor(tile / walls.width)];
				if (isSolid(walls, column, row)) continue;
				// In the corner of the tile, as close to a wall as it can be.
				const place = { x: column * tileSize - left, y: row * tileSize - top };
				const end = walk(alone(team, place));
				const tower = map.buildings[team].tower;
				if (!end || Math.abs(end.x - (tower.x + tower.width / 2)) > 100) {
					lost.push(`${column},${row}`);
				}
			}

			expect(lost).toEqual([]);
		},
		TIMEOUT,
	);

	it("sometimes lead by a side path, but not on the first trip", () => {
		const [spawn] = map.teams.blue.spawns;
		if (!spawn) throw new Error("there is no spawn");
		const laneY = map.lane[0]?.y ?? 0;
		/** How far from the lane a bot gets outside its base. */
		const detour = (damage: number) => {
			let furthest = 0;
			walk(alone("blue", spawn, { damage }), ({ x, y }) => {
				const { base } = map.teams.blue;
				if (x < base.x + base.width + tileSize) return;
				furthest = Math.max(furthest, Math.abs(y - laneY));
			});
			return furthest;
		};
		const trips = Array.from({ length: 40 }, (_, trip) => detour(100 + trip * 37));
		const bySide = trips.filter((furthest) => furthest > 250).length;

		expect(detour(0)).toBeLessThan(100);
		expect(bySide).toBeGreaterThan(3);
		expect(bySide).toBeLessThan(20);
	});
});
