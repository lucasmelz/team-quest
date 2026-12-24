import { describe, expect, it } from "vitest";
import type { FightRecord, MatchRecord } from "./play.ts";
import {
	shareOf,
	showReport,
	spreadOf,
	summarizeFights,
	summarizeMatches,
} from "./summary.ts";

const CORE = { end: "core", winner: "blue", decidedBy: "core-health" } as const;

/** A match that Blue won, with a Knight on each side. */
const match = (changes: Partial<MatchRecord> = {}): MatchRecord => ({
	level: "easy",
	seed: 1,
	seconds: 600,
	result: CORE,
	buildings: [],
	heroes: [
		{ team: "blue", heroClass: "knight", damage: 0, deaths: 0, upgrades: null },
		{ team: "red", heroClass: "knight", damage: 0, deaths: 0, upgrades: null },
	],
	...changes,
});

const fight = (changes: Partial<FightRecord>): FightRecord => ({
	classes: ["knight", "mage"],
	tier: 0,
	level: "easy",
	seed: 1,
	seconds: 5,
	winner: 0,
	...changes,
});

describe("shareOf", () => {
	it("says how far off it can be", () => {
		const few = shareOf(5, 10);
		const many = shareOf(500, 1000);

		expect(few.share).toBe(0.5);
		expect(few.from).toBeCloseTo(0.237, 3);
		expect(few.to).toBeCloseTo(0.763, 3);
		expect(many.from).toBeCloseTo(0.469, 3);
		expect(many.to).toBeCloseTo(0.531, 3);
	});

	it("isn't certain that what never happened can't happen", () => {
		const { share, from, to } = shareOf(0, 20);

		expect(share).toBe(0);
		expect(from).toBeCloseTo(0);
		expect(to).toBeCloseTo(0.161, 3);
	});

	it("knows nothing without any matches", () => {
		expect(shareOf(0, 0)).toEqual({ share: 0, from: 0, to: 1 });
	});
});

describe("spreadOf", () => {
	it("finds the middle, whatever the order", () => {
		expect(spreadOf([9, 1, 5])?.median).toBe(5);
		expect(spreadOf([4, 1, 2, 3])?.median).toBe(2.5);
	});

	it("leaves out the lowest and highest tenth", () => {
		const values = Array.from({ length: 101 }, (_, value) => value);
		expect(spreadOf(values)).toEqual({ median: 50, low: 10, high: 90 });
	});

	it("is nothing without values", () => {
		expect(spreadOf([])).toBeNull();
	});
});

describe("summarizeMatches", () => {
	it("counts who won and how", () => {
		const { wins, draws, ends } = summarizeMatches([
			match(),
			match({
				result: { end: "time", winner: "red", decidedBy: "tower-health" },
			}),
			match({ result: { end: "time", winner: "blue", decidedBy: "kills" } }),
			match({ result: { end: "time", winner: null, decidedBy: null } }),
		]);

		expect(wins.blue.share).toBe(0.5);
		expect(wins.red.share).toBe(0.25);
		expect(draws.share).toBe(0.25);
		// It is Core health that decides when a Core falls, but time didn't run out.
		expect(ends.core.share).toBe(0.25);
		expect(ends["core-health"].share).toBe(0);
		expect(ends["tower-health"].share).toBe(0.25);
		expect(ends.kills.share).toBe(0.25);
		expect(ends.nothing.share).toBe(0.25);
	});

	it("measures the length in minutes", () => {
		const matches = [540, 600, 720].map((seconds) => match({ seconds }));
		expect(summarizeMatches(matches).minutes?.median).toBe(10);
	});

	it("counts fallen Towers, but not Cores", () => {
		const { fallenTowers } = summarizeMatches([
			match({
				buildings: [
					{ team: "red", kind: "tower", health: 0 },
					{ team: "red", kind: "core", health: 0 },
					{ team: "blue", kind: "tower", health: 1 },
				],
			}),
			match(),
		]);
		expect(fallenTowers).toBe(0.5);
	});

	it("averages damage and deaths over every Hero of a class", () => {
		const hero = { team: "blue", upgrades: null } as const;
		const { classes } = summarizeMatches([
			match({
				heroes: [
					{ ...hero, heroClass: "archer", damage: 100, deaths: 1 },
					{ ...hero, heroClass: "archer", damage: 300, deaths: 4 },
					{ ...hero, heroClass: "mage", damage: 50, deaths: 7 },
				],
			}),
		]);

		expect(classes.archer).toEqual({ damage: 200, deaths: 2.5 });
		expect(classes.mage).toEqual({ damage: 50, deaths: 7 });
	});

	it("leaves matches that were over before 10:00 out of the upgrades", () => {
		const hero = { team: "blue", heroClass: "mage", damage: 0, deaths: 0 } as const;
		const { upgrades } = summarizeMatches([
			match(),
			match({
				heroes: [
					{ ...hero, upgrades: { afforded: 0.5, bought: 0.25 } },
					{ ...hero, upgrades: { afforded: 0.7, bought: 0.35 } },
				],
			}),
		]);

		expect(upgrades.matches).toBe(1);
		expect(upgrades.afforded?.median).toBeCloseTo(0.6);
		expect(upgrades.bought?.median).toBeCloseTo(0.3);
	});
});

describe("summarizeFights", () => {
	it("measures those that ended, and counts the others", () => {
		const { seconds, unfinished, wins } = summarizeFights([
			fight({ seconds: 4 }),
			fight({ seconds: 6, winner: 1 }),
			fight({ seconds: 8 }),
			fight({ seconds: null, winner: null }),
		]);

		expect(seconds?.median).toBe(6);
		expect(unfinished).toBe(1);
		expect(wins).toEqual([0.5, 0.25]);
	});
});

describe("showReport", () => {
	it("shows each level in a column of its own", () => {
		const report = showReport({
			settings: { firstSeed: 11, matches: 1, fights: 1 },
			matches: [
				match({ level: "easy", seconds: 571 }),
				match({ level: "difficult", seconds: 720 }),
			],
			fights: [fight({ level: "medium", seconds: 7 })],
		});
		const cells = (name: string) =>
			report
				.split("\n")
				.find((line) => line.startsWith(name))
				?.split(/ {3,}/);

		expect(report).toContain("seeds 11 to 11");
		expect(cells("Length")).toEqual([
			"Length",
			"9:31 (9:31 to 9:31)",
			"none",
			"12:00 (12:00 to 12:00)",
		]);
		expect(cells("Knight and Mage")?.[2]).toBe("7.0 (7.0 to 7.0), 100% / 0%");
	});
});
