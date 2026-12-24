import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { Difficulty } from "../../src/sim/bots.ts";
import type { Numbers } from "./numbers.ts";
import type { FightRecord, MatchRecord, Pairing } from "./play.ts";

export const LEVELS = [
	"easy",
	"medium",
	"difficult",
] as const satisfies readonly Difficulty[];

/** Every way in which two classes can meet. */
export const PAIRINGS = [
	["knight", "knight"],
	["knight", "archer"],
	["knight", "mage"],
	["archer", "archer"],
	["archer", "mage"],
	["mage", "mage"],
] as const satisfies readonly Pairing["classes"][];
const TIERS = [0, 1, 2, 3] as const;

/** What to play. The same settings and numbers always give the same report. */
export type Settings = {
	/** The matches have this seed, the next one, and so on. */
	firstSeed: number;
	/** How many on each level. */
	matches: number;
	/** How many for each pairing of classes, on each tier of gear. */
	fights: number;
};

export type Job =
	| { kind: "match"; level: Difficulty; seed: number }
	| { kind: "fight"; pairing: Pairing; level: Difficulty; seed: number };

export type Done =
	| { kind: "match"; index: number; record: MatchRecord }
	| { kind: "fight"; index: number; record: FightRecord };

export const jobsOf = ({ firstSeed, matches, fights }: Settings): Job[] => {
	const seeds = (count: number) =>
		Array.from({ length: count }, (_, index) => firstSeed + index);
	return [
		...LEVELS.flatMap((level) =>
			seeds(matches).map((seed): Job => ({ kind: "match", level, seed })),
		),
		...LEVELS.flatMap((level) =>
			PAIRINGS.flatMap((classes) =>
				TIERS.flatMap((tier, index) =>
					// No two fights of the same classes have the same luck.
					seeds(fights).map((seed): Job => ({
						kind: "fight",
						pairing: { classes, tier },
						level,
						seed: seed + index * fights,
					})),
				),
			),
		),
	];
};

/** Leaves most of the computer to others. */
const WORKERS = Math.min(6, availableParallelism());

/** Plays everything in several threads, and returns it in a fixed order. */
export const playJobs = async (
	jobs: readonly Job[],
	numbers: Numbers,
	onProgress: (done: number) => void = () => {},
) => {
	const done: Done[] = [];
	await Promise.all(
		Array.from({ length: Math.min(WORKERS, jobs.length) }, (_, thread) => {
			const mine = jobs.flatMap((job, index) =>
				index % WORKERS === thread ? [{ job, index }] : [],
			);
			const worker = new Worker(new URL("./worker.ts", import.meta.url), {
				workerData: { jobs: mine, numbers },
			});
			return new Promise<void>((resolve, reject) => {
				worker.on("message", (message: Done) => {
					done.push(message);
					onProgress(done.length);
				});
				worker.on("error", reject);
				worker.on("exit", () => resolve());
			});
		}),
	);
	done.sort((one, other) => one.index - other.index);
	return {
		matches: done.flatMap((one) => (one.kind === "match" ? [one.record] : [])),
		fights: done.flatMap((one) => (one.kind === "fight" ? [one.record] : [])),
	};
};
