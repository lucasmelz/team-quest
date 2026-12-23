import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	enemyInputs,
	placeEnemies,
} from "../src/game/scenes/practiceEnemies.ts";
import { balance } from "../src/sim/balance.ts";
import {
	STEPS_PER_SECOND,
	createSimulation,
	maxHealth,
} from "../src/sim/simulation.ts";
import type {
	HeroClass,
	HeroInput,
	MatchEvent,
	MatchState,
} from "../src/sim/state.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

// On the map that ships, so that a change made in Tiled is checked too.
const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);
const { teams } = map;
const simulation = createSimulation(map);

const PLAYER = 0;

/** Plays the practice match from the player's spawn, for some seconds. */
const practise = (
	heroClass: HeroClass,
	seconds: number,
	play: (player: { x: number; y: number }, step: number) => Partial<HeroInput>,
) => {
	const spawn = teams.blue.spawns[0] ?? { x: 0, y: 0 };
	let state = simulation.start({
		seed: 1,
		heroes: [
			{ id: PLAYER, heroClass, team: "blue", ...spawn },
			...placeEnemies(),
		],
	});
	const events: MatchEvent[] = [];
	const playerOf = () => {
		const player = state.heroes.find(({ id }) => id === PLAYER);
		if (!player) throw new Error("the player is gone");
		return player;
	};
	for (let step = 0; step < seconds * STEPS_PER_SECOND; step++) {
		const input: HeroInput = {
			moveX: 0,
			moveY: 0,
			aim: 0,
			buttons: { attack: false, q: false, e: false },
			...play(playerOf(), step),
		};
		const result = simulation.step(state, {
			...enemyInputs(state),
			[PLAYER]: input,
		});
		state = result.state;
		events.push(...result.events);
	}
	return { state, events, player: playerOf() };
};

describe("practice enemies", () => {
	it("leave the player alone in base", () => {
		const { events } = practise("archer", 20, () => ({}));

		expect(events.map(({ type }) => type)).not.toContain("hero-hit");
	});

	it("kill a player who stands in front of them, who respawns in base", () => {
		const { player, events } = practise("archer", 25, ({ x, y }) => ({
			moveX: x < 400 ? 1 : 0,
			moveY: y < 1100 ? 1 : 0,
		}));
		const deaths = events.filter((event) => event.type === "hero-died");

		expect(deaths).toMatchObject([{ heroId: PLAYER }]);
		expect(events).toContainEqual({ type: "hero-respawned", heroId: PLAYER });
		expect(player.health).toBeGreaterThan(0);
	});

	it.each(["knight", "archer"] as const)("can be killed as the %s", (heroClass) => {
		// The one that stands still, from the left of it.
		const target = placeEnemies()[0];
		if (!target) throw new Error("there are no enemies");
		const { events } = practise(heroClass, 25, ({ x, y }) => ({
			moveX: x < target.x - 45 ? 1 : 0,
			moveY: y < target.y - 5 ? 1 : 0,
			aim: Math.atan2(target.y - y, target.x - x),
			buttons: { attack: true, q: false, e: false },
		}));

		expect(events).toContainEqual({
			type: "hero-died",
			heroId: target.id,
			killerId: PLAYER,
		});
	});

	it("stun a player who stands in the way of the one that charges", () => {
		const { events } = practise("knight", 12, ({ x, y }) => ({
			moveX: x < 400 ? 1 : 0,
			moveY: y < 970 ? 1 : 0,
		}));

		expect(events).toContainEqual({
			type: "hero-hit",
			heroId: PLAYER,
			attackerId: 103,
			damage: balance.knight.charge.damage,
		});
		expect(events).toContainEqual({
			type: "ability-used",
			heroId: 103,
			ability: "charge",
		});
	});

	it("stand outside both bases", () => {
		const { base } = teams.blue;
		for (const { y } of placeEnemies()) {
			expect(y).toBeGreaterThan(base.y + base.height);
		}
	});

	it("leave the minions alone, and are left alone", () => {
		const { state, events } = practise("archer", 100, () => ({}));
		const heroIds = new Set(state.heroes.map(({ id }) => id));

		expect(state.minions.length).toBeGreaterThan(0);
		for (const event of events) {
			expect(event.type).not.toBe("hero-hit");
			if (event.type === "minion-hit") {
				expect(heroIds).not.toContain(event.attackerId);
			}
		}
	});

	it("walk back to their posts after they die and respawn", () => {
		// Without minions, who would attack them on the way.
		const simulation = createSimulation({ ...map, lane: [] });
		const start = simulation.start({ seed: 1, heroes: placeEnemies() });
		let state: MatchState = {
			...start,
			heroes: start.heroes.map((hero) => ({
				...hero,
				health: 0,
				death: { elapsed: 0, duration: 1 },
			})),
		};
		state = simulation.step(state, {}).state;
		expect(state.heroes.map(({ x, y }) => ({ x, y }))).toEqual(teams.red.spawns);

		// Just before the one that walks leaves its first post again.
		while (state.step < 29.9 * STEPS_PER_SECOND) {
			state = simulation.step(state, enemyInputs(state)).state;
		}
		for (const [index, { x, y }] of placeEnemies().entries()) {
			const hero = state.heroes[index];
			expect(Math.abs((hero?.x ?? 0) - x)).toBeLessThan(6);
			expect(Math.abs((hero?.y ?? 0) - y)).toBeLessThan(6);
			// So no Tower shot at them either.
			expect(hero?.health).toBe(maxHealth(hero?.heroClass ?? "knight"));
		}
	});
});

describe("arrows on the map", () => {
	/** How far an arrow gets, shot from a place where only trees are ahead. */
	const flight = (from: { x: number; y: number }, aim: number) => {
		let state = simulation.start({
			seed: 1,
			heroes: [{ id: PLAYER, team: "blue", heroClass: "archer", ...from }],
		});
		let furthest = 0;
		for (let step = 0; step < 2 * STEPS_PER_SECOND; step++) {
			const input: HeroInput = {
				moveX: 0,
				moveY: 0,
				aim,
				buttons: { attack: step === 0, q: false, e: false },
			};
			state = simulation.step(state, { [PLAYER]: input }).state;
			furthest = Math.max(furthest, state.shots[0]?.travelled ?? 0);
		}
		return furthest;
	};
	const UP = -Math.PI / 2;

	it("stop at the trees beside the lane", () => {
		// Row 13 is forest here, so the ground is open from 448 px down.
		const { grid } = map;
		expect(grid.solid[13 * grid.width + 40]).toBe(true);
		expect(grid.solid[14 * grid.width + 40]).toBe(false);

		const standing = { x: 40.5 * 32, y: 448 + 150 };
		// The ground below an arrow is 16 px further down than the arrow.
		expect(flight(standing, UP)).toBeLessThanOrEqual(166);
		expect(flight(standing, UP)).toBeGreaterThan(166 - 14);
		expect(flight(standing, 0)).toBeGreaterThan(330);
	});

	it("can be shot away from the trees that an Archer stands against", () => {
		const against = { x: 40.5 * 32, y: 448 };

		expect(flight(against, UP)).toBe(0);
		expect(flight(against, Math.PI / 2)).toBeGreaterThan(330);
		expect(flight(against, 0)).toBeGreaterThan(330);
	});
});
