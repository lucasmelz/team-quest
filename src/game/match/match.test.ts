import { describe, expect, it } from "vitest";
import type {
	HeroState,
	MatchState,
	MinionState,
	ShotState,
} from "../../sim/state";
import { StepClock } from "./StepClock";
import { blendStates } from "./blendStates";
import { type Hit, hitLook, nextHit } from "./hitLook";
import { formatMatchTime, stepOfTime } from "./matchTime";

describe("StepClock", () => {
	it("takes 30 steps a second at any frame rate", () => {
		for (const framesPerSecond of [24, 30, 60, 144]) {
			const clock = new StepClock();
			let taken = 0;
			for (let frame = 0; frame <= framesPerSecond * 10; frame++) {
				const { steps, blend } = clock.advance((frame * 1000) / framesPerSecond);
				taken += steps;
				expect(blend).toBeGreaterThanOrEqual(0);
				expect(blend).toBeLessThan(1);
			}
			// Rounding may leave the last step for the next frame.
			expect(Math.abs(taken - 300)).toBeLessThanOrEqual(1);
		}
	});

	it("says how far a frame is between two steps", () => {
		const clock = new StepClock();
		clock.advance(1000);

		expect(clock.advance(1050).steps).toBe(1);
		expect(clock.advance(1060).blend).toBeCloseTo(0.8);
		// Two more steps, at 1066.7 and at 1100.
		const { ages } = clock.advance(1110);
		expect(ages.map(Math.round)).toEqual([43, 10]);
	});

	it("does not make up for a long pause or a clock that goes back", () => {
		const clock = new StepClock();
		clock.advance(0);

		expect(clock.advance(60_000).steps).toBeLessThan(10);
		expect(clock.advance(59_000).steps).toBe(0);
	});
});

describe("the time in a match", () => {
	it("is shown in minutes and seconds, never ahead of time", () => {
		expect([0, 29.9, 30, 7 * 1800 + 59.9 * 30, 21600].map(formatMatchTime)).toEqual(
			["0:00", "0:00", "0:01", "7:59", "12:00"],
		);
	});

	it("can be read back, with anything else as the start", () => {
		expect(stepOfTime("11:50")).toBe(710 * 30);
		expect(formatMatchTime(stepOfTime("4:07"))).toBe("4:07");
		for (const wrong of [null, "", "soon", "1:75", "-1:00", "123:00"]) {
			expect(stepOfTime(wrong)).toBe(0);
		}
	});
});

describe("a character that was hit", () => {
	it("is all white at first, and then has a border that fades", () => {
		const hit = nextHit(null, 1000);
		const looks = [1000, 1049, 1050, 1100, 1150, 9000].map((now) =>
			hitLook(hit, now),
		);

		expect(looks).toEqual([
			{ isWhite: true, border: 1 },
			{ isWhite: true, border: 1 },
			{ isWhite: false, border: 1 },
			{ isWhite: false, border: 0.5 },
			{ isWhite: false, border: 0 },
			{ isWhite: false, border: 0 },
		]);
		expect(hitLook(null, 1000)).toEqual({ isWhite: false, border: 0 });
	});

	it("shows every hit, but turns white at most three times a second", () => {
		let hit: Hit | null = null;
		let flashes = 0;
		for (let now = 0; now < 3000; now += 100) {
			hit = nextHit(hit, now);
			const { isWhite, border } = hitLook(hit, now);
			expect(border).toBe(1);
			if (isWhite) flashes++;
		}

		expect(flashes).toBeGreaterThan(3);
		expect(flashes).toBeLessThanOrEqual(9);
	});
});

describe("blendStates", () => {
	const hero = (changes: Partial<HeroState>): HeroState => ({
		id: 0,
		team: "blue",
		heroClass: "archer",
		x: 0,
		y: 0,
		moving: true,
		aim: 0,
		attack: null,
		dash: null,
		cooldowns: { q: 0, e: 0 },
		effects: [],
		health: 450,
		death: null,
		kills: 0,
		gold: 0,
		gear: { weapon: 0, armour: 0, boots: 0 },
		deaths: 0,
		damage: 0,
		...changes,
	});
	const shot = (id: number, x: number): ShotState => ({
		id,
		kind: "arrow",
		attackerId: 0,
		team: "blue",
		damage: 50,
		x,
		y: 0,
		angle: 0,
		travelled: 0,
	});
	const match = (
		step: number,
		heroes: HeroState[],
		shots: ShotState[] = [],
		minions: MinionState[] = [],
	): MatchState => ({
		step,
		random: 0,
		nextShotId: 9,
		nextMinionId: 9,
		heroes,
		minions,
		shots,
		buildings: [],
		result: null,
	});

	it("draws heroes and shots part of the way between two steps", () => {
		const blended = blendStates(
			match(4, [hero({ x: 10, y: 20 })], [shot(1, 100)]),
			match(5, [hero({ x: 20, y: 40 })], [shot(1, 120)]),
			0.25,
		);

		expect(blended.step).toBe(4.25);
		expect(blended.heroes[0]).toMatchObject({ x: 12.5, y: 25 });
		expect(blended.shots[0]?.x).toBe(105);
	});

	it("draws newcomers where they appear, and nothing that is gone", () => {
		const blended = blendStates(
			match(4, [hero({})], [shot(1, 100)]),
			match(5, [hero({}), hero({ id: 1, x: 50 })], [shot(2, 30)]),
			0.5,
		);

		expect(blended.heroes[1]?.x).toBe(50);
		expect(blended.shots).toEqual([shot(2, 30)]);
	});

	it("draws minions part of the way, and their attacks from the start", () => {
		const minion = (id: number, x: number, cooldown: number): MinionState => ({
			id,
			team: "red",
			kind: "melee",
			x,
			y: 0,
			moving: true,
			aim: 0,
			laneOffset: 0,
			strength: 1,
			health: 250,
			cooldown,
			effects: [],
		});
		const { minions } = blendStates(
			match(4, [], [], [minion(1, 10, 5), minion(2, 0, 1), minion(3, 0, 0)]),
			match(5, [], [], [minion(1, 20, 4), minion(2, 0, 30), minion(4, 70, 0)]),
			0.5,
		);

		expect(minions.map(({ id, x, cooldown }) => [id, x, cooldown])).toEqual([
			[1, 15, 4.5],
			[2, 0, 30],
			[4, 70, 0],
		]);
	});

	it("draws a Hero who respawns in base, not on the way there", () => {
		const blended = blendStates(
			match(4, [hero({ x: 900, death: { elapsed: 149, duration: 150 } })]),
			match(5, [hero({ x: 100 })]),
			0.5,
		);

		expect(blended.heroes[0]?.x).toBe(100);
	});

	it("turns a rolling Hero smoothly, from the start of the Roll", () => {
		const rolling = (elapsed: number) =>
			hero({ dash: { ability: "roll", angle: 0, elapsed, passed: [] } });
		const elapsed = (from: HeroState, to: HeroState) =>
			blendStates(match(4, [from]), match(5, [to]), 0.5).heroes[0]?.dash
				?.elapsed;

		expect(elapsed(hero({}), rolling(1))).toBe(0.5);
		expect(elapsed(rolling(3), rolling(4))).toBe(3.5);
		expect(elapsed(rolling(7), hero({}))).toBeUndefined();
	});

	it("carries an attack on, and begins a new one from the start", () => {
		const attacking = (elapsed: number) =>
			hero({ attack: { elapsed, aim: 0, ability: null } });
		const elapsed = (from: HeroState, to: HeroState) =>
			blendStates(match(4, [from]), match(5, [to]), 0.5).heroes[0]?.attack
				?.elapsed;

		expect(elapsed(attacking(7), attacking(8))).toBe(7.5);
		expect(elapsed(attacking(25), attacking(0))).toBe(0);
		expect(elapsed(attacking(7), hero({}))).toBeUndefined();
	});
});
