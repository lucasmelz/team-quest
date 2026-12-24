import { describe, expect, it } from "vitest";
import { balance } from "../../src/sim/balance.ts";
import { type Job, LEVELS, PAIRINGS, jobsOf, playJobs } from "./jobs.ts";
import type { Numbers } from "./numbers.ts";
import { createMatches } from "./play.ts";

const TIMEOUT = 60_000;

const fightJobs = (classes: (typeof PAIRINGS)[number], count: number) =>
	Array.from(
		{ length: count },
		(_, index): Job => ({
			kind: "fight",
			pairing: { classes, tier: 0 },
			level: "difficult",
			seed: index + 1,
		}),
	);

describe("jobsOf", () => {
	const jobs = jobsOf({ firstSeed: 5, matches: 3, fights: 2 });

	it("plays the same seeds on every level", () => {
		for (const level of LEVELS) {
			const seeds = jobs.flatMap((job) =>
				job.kind === "match" && job.level === level ? [job.seed] : [],
			);
			expect(seeds).toEqual([5, 6, 7]);
		}
	});

	it("lets every two classes fight with another seed each time", () => {
		for (const level of LEVELS) {
			for (const classes of PAIRINGS) {
				const seeds = jobs.flatMap((job) =>
					job.kind === "fight" &&
					job.level === level &&
					job.pairing.classes === classes
						? [job.seed]
						: [],
				);
				// Two on each of the four tiers.
				expect(seeds).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
			}
		}
	});
});

describe("playJobs", () => {
	it(
		"plays the same again, whichever thread is first",
		async () => {
			const jobs: Job[] = [
				{ kind: "match", level: "difficult", seed: 1 },
				{ kind: "match", level: "easy", seed: 2 },
				...fightJobs(["archer", "mage"], 8),
			];
			const once = await playJobs(jobs, balance);
			const again = await playJobs(jobs, balance);

			expect(again).toEqual(once);
			expect(once.matches.map(({ seed }) => seed)).toEqual([1, 2]);
			expect(once.fights.map(({ seed }) => seed)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
			// The same as without threads, too.
			expect(createMatches()("difficult", 1)).toEqual(once.matches[0]);
		},
		TIMEOUT,
	);

	it(
		"goes by the numbers it gets",
		async () => {
			const { knight } = balance;
			// The first swing kills. Only a Charge can come before it.
			const strong = { ...knight, damage: knight.health } as unknown;
			const numbers = { ...balance, knight: strong } as Numbers;
			const jobs = fightJobs(["knight", "knight"], 4);
			const usual = await playJobs(jobs, balance);
			const deadly = await playJobs(jobs, numbers);

			expect(usual.fights).toHaveLength(4);
			for (const { seconds } of usual.fights) expect(seconds).toBeGreaterThan(5);
			expect(deadly.fights).toHaveLength(4);
			for (const { seconds } of deadly.fights) expect(seconds).toBeLessThan(2);
		},
		TIMEOUT,
	);

	it("passes on what goes wrong in a thread", async () => {
		const numbers = { ...balance, knight: {} } as unknown as Numbers;
		await expect(
			playJobs(fightJobs(["knight", "knight"], 1), numbers),
		).rejects.toThrow("knight.health");
	});
});
