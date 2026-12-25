import { describe, expect, it } from "vitest";
import type {
	BuildingState,
	HeroState,
	MatchResult,
	MatchState,
	MinionState,
	ShotState,
} from "../../sim/state";
import { INPUTS_PER_MESSAGE, STATE_BYTES } from "../config";
import { decodeInputs, encodeInputs } from "./inputs";
import {
	decodeForGuest,
	decodeState,
	encodeState,
	type OwnHero,
	withOwnHero,
} from "./stateCodec";

const hero = (changes: Partial<HeroState> = {}): HeroState => ({
	id: 5,
	team: "red",
	heroClass: "mage",
	x: 3123.4375,
	y: 77.5,
	moving: true,
	aim: -2.5,
	attack: { elapsed: 32, aim: 3.1, ability: "fireball" },
	dash: { ability: "roll", angle: -0.7, elapsed: 7, passed: [] },
	cooldowns: { q: 240, e: 360 },
	effects: [
		{ kind: "stun", remaining: 1 },
		{ kind: "slow", amount: 0, remaining: 1 },
		{ kind: "damage-reduction", amount: 0, remaining: 1 },
	],
	health: 412.375,
	death: { elapsed: 599, duration: 600 },
	gold: 12345,
	gear: { weapon: 3, armour: 1, boots: 2 },
	kills: 31,
	deaths: 12,
	damage: 123456,
	...changes,
});
const minion = (changes: Partial<MinionState> = {}): MinionState => ({
	id: 1234,
	team: "red",
	kind: "ranged",
	x: 1600.25,
	y: 640,
	moving: true,
	aim: Math.PI / 2,
	laneOffset: 0,
	strength: 1.2 ** 3,
	health: 259.125,
	cooldown: 36,
	effects: [{ kind: "slow", amount: 0, remaining: 1 }],
	...changes,
});
const shot = (changes: Partial<ShotState> = {}): ShotState => ({
	id: 40000,
	kind: "orb",
	team: "red",
	x: 10,
	y: 20.0625,
	angle: -Math.PI / 4,
	attackerId: -1,
	damage: 0,
	travelled: 0,
	...changes,
});
const building = (changes: Partial<BuildingState> = {}): BuildingState => ({
	id: 9,
	team: "red",
	kind: "tower",
	ground: { x: 2560, y: 576, width: 96, height: 64 },
	health: 3999.5,
	cooldown: 30,
	target: { id: 1234, provoked: true },
	...changes,
});
const match = (changes: Partial<MatchState> = {}): MatchState => ({
	step: 21599,
	random: 0,
	nextShotId: 0,
	nextMinionId: 0,
	heroes: [],
	minions: [],
	shots: [],
	buildings: [],
	result: null,
	...changes,
});

/** The same state, except that angles and strengths may be a little off. */
const nearly = <T>(value: T): T => {
	if (Array.isArray(value)) return value.map(nearly) as T;
	if (typeof value !== "object" || value === null) return value;
	return Object.fromEntries(
		Object.entries(value).map(([key, each]: [string, unknown]) =>
			["aim", "angle", "strength"].includes(key)
				? [key, expect.closeTo(each as number, 1)]
				: [key, nearly(each)],
		),
	) as T;
};

describe("the encoded state", () => {
	it("brings back everything that Guests see", () => {
		const state = match({
			heroes: [
				hero(),
				hero({
					id: 0,
					team: "blue",
					heroClass: "knight",
					attack: null,
					gold: 0,
					gear: { weapon: 0, armour: 3, boots: 1 },
				}),
				hero({ id: 2, heroClass: "archer", dash: null, effects: [] }),
				hero({ id: 3, death: null, moving: false }),
			],
			minions: [
				minion(),
				minion({ team: "blue", kind: "melee", moving: false, effects: [] }),
			],
			shots: (["arrow", "bolt", "fireball", "orb"] as const).flatMap((kind) => [
				shot({ kind }),
				shot({ kind, team: "blue" }),
			]),
			buildings: [
				building(),
				building({ kind: "core", team: "blue", target: null, health: 0 }),
			],
		});

		expect(decodeState(1, encodeState(1, state))).toEqual(nearly(state));
	});

	it("brings back every way in which a match can end", () => {
		for (const result of [
			{ end: "core", winner: "blue", decidedBy: "core-health" },
			{ end: "time", winner: "red", decidedBy: "tower-health" },
			{ end: "time", winner: "blue", decidedBy: "kills" },
			{ end: "time", winner: null, decidedBy: null },
		] satisfies MatchResult[]) {
			const decoded = decodeState(1, encodeState(1, match({ result })));
			expect(decoded?.result).toEqual(result);
		}
	});

	it("never shows a living Hero without health", () => {
		const state = match({ heroes: [hero({ health: 0.01 }), hero({ health: 0 })] });
		const { heroes } = decodeState(1, encodeState(1, state)) ?? { heroes: [] };

		expect(heroes[0]?.health).toBeGreaterThan(0);
		expect(heroes[1]?.health).toBe(0);
	});

	it("belongs to one match", () => {
		expect(decodeState(2, encodeState(1, match()))).toBeNull();
		// Only the last byte of the number is sent.
		expect(decodeState(300, encodeState(300, match()))?.step).toBe(21599);
	});

	it("is small enough in the largest fight there can be", () => {
		const times = <T>(count: number, item: T) =>
			Array.from({ length: count }, () => item);
		// Both Volleys and every other Hero's shot, and an orb of every ranged
		// minion, if half of the 40 are ranged.
		const shots = 2 * 6 + 2 * 2 + 20;
		const bytes = encodeState(
			1,
			match({
				heroes: times(6, hero()),
				minions: times(40, minion()),
				shots: times(shots, shot()),
				buildings: times(4, building()),
			}),
		);

		// All that a Guest can suffer or enjoy at once.
		const effects = [
			{ kind: "stun", remaining: 23 },
			{ kind: "slow", amount: 0.4, remaining: 90 },
			{ kind: "damage-reduction", amount: 0.6, remaining: 90 },
		] as const;
		const sent = withOwnHero(bytes, { applied: 21600, effects });
		expect(sent.byteLength).toBeLessThanOrEqual(STATE_BYTES);
	});
});

describe("what a Guest gets about their own Hero", () => {
	it("is exact, and doesn't change the state", () => {
		const state = match({ heroes: [hero()] });
		for (const own of [
			{ applied: 70_000, effects: [] },
			{
				applied: 0,
				effects: [
					{ kind: "stun", remaining: 23 },
					{ kind: "slow", amount: 0.4, remaining: 90 },
				],
			},
			{ applied: null, effects: [] },
		] satisfies OwnHero[]) {
			const bytes = withOwnHero(encodeState(1, state), own);
			expect(decodeForGuest(1, bytes)).toEqual({ state: nearly(state), own });
			expect(decodeForGuest(2, bytes)).toBeNull();
		}
	});
});

describe("an encoded input", () => {
	it("brings back the same input", () => {
		for (const [moveX, moveY] of [
			[-1, 1],
			[0, 0],
			[1, -1],
		] as const) {
			for (const button of ["attack", "q", "e"] as const) {
				const buttons = { attack: false, q: false, e: false, [button]: true };
				const input = { moveX, moveY, aim: -1.25, buttons };
				const inputs = Array.from({ length: INPUTS_PER_MESSAGE }, (_, index) => ({
					number: 70_000 + index,
					input: { ...input, aim: index / 4 },
				}));

				expect(decodeInputs(encodeInputs(inputs))).toEqual(
					inputs.map(({ number }, index) => ({
						number,
						input: { ...input, aim: expect.closeTo(index / 4, 3) },
					})),
				);
			}
		}
	});

	it("is ignored if it is anything else", () => {
		const tooMany = 4 + 3 * (INPUTS_PER_MESSAGE + 1);
		for (const wrong of [
			...[0, 4, 8, tooMany].map((size) => new ArrayBuffer(size)),
			"hello",
			null,
		]) {
			expect(decodeInputs(wrong)).toBeNull();
		}
	});
});
