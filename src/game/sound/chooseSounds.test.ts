import { describe, expect, it } from "vitest";
import { createSimulation } from "../../sim/simulation";
import type { MatchEvent, MatchResult, MatchState } from "../../sim/state";
import {
	type PlayingSound,
	type Sound,
	chooseSounds,
	soundsOf,
} from "./chooseSounds";
import { soundVolumes } from "./sounds";

const ME = 0;
const ENEMY = 1;
const ALLY = 2;

/** The player's Knight at 0, 0, and others some way to the right of it. */
const stateWith = ({
	enemyAt = 100,
	minionAt = 100,
	step = 100,
}: { enemyAt?: number; minionAt?: number; step?: number } = {}): MatchState => {
	const { start } = createSimulation({
		grid: { width: 1, height: 1, tileSize: 32, solid: [false] },
		teams: {
			blue: { base: { x: 0, y: 0, width: 1, height: 1 }, spawns: [{ x: 0, y: 0 }] },
			red: { base: { x: 0, y: 0, width: 1, height: 1 }, spawns: [{ x: 0, y: 0 }] },
		},
		lane: [],
		buildings: null,
	});
	const state = start({
		seed: 1,
		heroes: [
			{ id: ME, team: "blue", heroClass: "knight", x: 0, y: 0 },
			{ id: ENEMY, team: "red", heroClass: "archer", x: enemyAt, y: 0 },
			{ id: ALLY, team: "blue", heroClass: "mage", x: enemyAt, y: 0 },
		],
	});
	const ground = { x: 3000, y: 0, width: 96, height: 64 };
	const building = { team: "red", ground, health: 0, cooldown: 0, target: null } as const;
	return {
		...state,
		step,
		minions: [
			{
				id: 9,
				team: "red",
				kind: "melee",
				x: minionAt,
				y: 0,
				moving: false,
				aim: 0,
				laneOffset: 0,
				strength: 1,
				health: 100,
				cooldown: 0,
				effects: [],
			},
		],
		buildings: [
			{ ...building, id: 5, kind: "tower" },
			{ ...building, id: 6, kind: "core" },
		],
	};
};

/** What the player hears of an event in the step after `state`. */
const hear = (
	event: MatchEvent,
	state = stateWith(),
	before: MatchState | null = { ...state, step: state.step - 1 },
) => soundsOf([event], { before, state, playerId: ME })[0];

const swing: MatchEvent = { type: "attack-started", heroId: ME };
const bow: MatchEvent = { type: "attack-started", heroId: ENEMY };
const coins: MatchEvent = { type: "gear-bought", heroId: ME, slot: "boots", tier: 1 };
const towerFalls: MatchEvent = { type: "building-destroyed", buildingId: 5, killerId: 9 };
const ended = (winner: "blue" | "red" | null): MatchEvent => ({
	type: "match-ended",
	result: { end: "time", winner, decidedBy: winner && "kills" } as MatchResult,
});

describe("what happens in a match", () => {
	it.each<[string, MatchEvent]>([
		["swing", swing],
		["bow", bow],
		["bolt", { type: "attack-started", heroId: ALLY }],
		["charge", { type: "ability-used", heroId: ME, ability: "charge" }],
		["guard", { type: "ability-used", heroId: ME, ability: "guard" }],
		["volley", { type: "ability-used", heroId: ENEMY, ability: "volley" }],
		["roll", { type: "ability-used", heroId: ENEMY, ability: "roll" }],
		["fireball", { type: "ability-used", heroId: ALLY, ability: "fireball" }],
		["frost", { type: "ability-used", heroId: ALLY, ability: "frost" }],
		["explosion", { type: "fireball-exploded", attackerId: ALLY, shotId: 1, x: 50, y: 0 }],
		["hero-hit", { type: "hero-hit", heroId: ME, attackerId: 9, damage: 1 }],
		["minion-hit", { type: "minion-hit", minionId: 9, attackerId: 8, damage: 1 }],
		["hero-death", { type: "hero-died", heroId: ENEMY, killerId: ME }],
		["minion-death", { type: "minion-died", minionId: 9, killerId: ME }],
		["purchase", coins],
		["tower-fall", towerFalls],
		["core-fall", { type: "building-destroyed", buildingId: 6, killerId: 9 }],
		["win", ended("blue")],
		["defeat", ended("red")],
		["draw", ended(null)],
	])("sounds like %s", (name, event) => {
		expect(hear(event)?.name).toBe(name);
	});

	it("is heard at a building, too", () => {
		const state = stateWith();
		const hit: MatchEvent = { type: "building-hit", buildingId: 5, attackerId: 9, damage: 1 };
		expect(hear(hit, state)).toBeUndefined();

		const buildings = state.buildings.map((each) => ({
			...each,
			ground: { ...each.ground, x: 100 },
		}));
		expect(hear(hit, { ...state, buildings })?.name).toBe("building-hit");
	});

	it("is quieter further away, and silent beyond that", () => {
		const volumes = [50, 300, 500, 700, 1200].map(
			(enemyAt) => hear(bow, stateWith({ enemyAt }))?.volume ?? 0,
		);
		expect(volumes[0]).toBe(soundVolumes.bow);
		expect(volumes[4]).toBe(0);
		for (let index = 1; index < volumes.length - 1; index++) {
			expect(volumes[index]).toBeLessThan(volumes[index - 1] ?? 0);
			expect(volumes[index]).toBeGreaterThan(0);
		}
	});

	it("is as loud everywhere if a building falls or the match ends", () => {
		// The Tower is 3000 px away.
		expect(hear(towerFalls)?.volume).toBe(soundVolumes["tower-fall"]);
		expect(hear(ended("blue"))?.volume).toBe(soundVolumes.win);
	});

	it("is mostly for the buyer if it is a purchase", () => {
		const mine = hear(coins)?.volume ?? 0;
		const theirs = hear({ ...coins, heroId: ALLY })?.volume ?? 0;

		expect(mine).toBe(soundVolumes.purchase);
		expect(theirs).toBeGreaterThan(0);
		expect(theirs).toBeLessThan(mine / 2);
	});

	it("is heard where a minion died, although the state has lost it", () => {
		const before = stateWith({ step: 99 });
		const state = { ...stateWith(), minions: [] };
		const death: MatchEvent = { type: "minion-died", minionId: 9, killerId: ME };

		expect(hear(death, state, before)?.name).toBe("minion-death");
		expect(hear(death, state, state)).toBeUndefined();
	});

	it("is not heard late, except for the result", () => {
		const state = stateWith({ step: 1000 });
		const sinceStep = (step: number) => ({ ...state, step });

		// A frame that took a little long is no reason to be silent.
		expect(hear(swing, state, sinceStep(993))).toBeDefined();
		// From a hidden tab or a lost connection, the first look at a match, and a
		// Host who goes on from a little earlier.
		for (const before of [sinceStep(940), null, sinceStep(1010)]) {
			expect(hear(swing, state, before)).toBeUndefined();
			expect(hear(towerFalls, state, before)).toBeUndefined();
			expect(hear(ended("red"), state, before)?.name).toBe("defeat");
		}
	});
});

describe("many sounds at once", () => {
	const sound = (changes: Partial<Sound> = {}): Sound => ({
		name: "minion-hit",
		volume: 0.2,
		rank: 0,
		delay: 0,
		...changes,
	});
	const playing = (changes: Partial<PlayingSound> = {}): PlayingSound => ({
		name: "minion-hit",
		rank: 0,
		start: 0,
		end: 1,
		...changes,
	});

	it("play the same one once, as loud as the nearest", () => {
		const near = sound({ volume: 0.3 });
		expect(chooseSounds([sound(), near, sound()], [], 0)).toEqual([near]);
	});

	it("play the same one again only a little later", () => {
		const before = [playing({ start: 0 })];
		expect(chooseSounds([sound()], before, 0.05)).toEqual([]);
		expect(chooseSounds([sound()], before, 0.2)).toHaveLength(1);
		expect(chooseSounds([sound({ name: "bow" })], before, 0.05)).toHaveLength(1);
	});

	it("never leave out what the player does for what others do", () => {
		const mine = sound({ rank: 1 });
		expect(chooseSounds([mine], [playing()], 0.01)).toEqual([mine]);
		expect(chooseSounds([mine], [playing({ rank: 1 })], 0.01)).toEqual([]);
	});

	it("leave out the least important ones when there are too many", () => {
		const crowd = (count: number) =>
			Array.from({ length: count }, () => playing({ name: "swing" }));
		const other = sound({ name: "bow", volume: 0.4 });
		const mine = sound({ name: "charge", rank: 1, volume: 0.1 });
		const fall = sound({ name: "tower-fall", rank: 2 });
		const names = (count: number) =>
			chooseSounds([other, mine, fall], crowd(count), 0.5).map(({ name }) => name);

		expect(names(0)).toEqual(["tower-fall", "charge", "bow"]);
		expect(names(5)).toEqual(["tower-fall", "charge"]);
		expect(names(9)).toEqual(["tower-fall"]);
		expect(names(13)).toEqual(["tower-fall"]);
		expect(names(14)).toEqual([]);
		// All of them are over by then.
		expect(chooseSounds([other], crowd(14), 2)).toEqual([other]);
	});
});
