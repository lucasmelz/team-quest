// Plays some of a report's matches and fights in a thread of its own.
import { registerHooks } from "node:module";
import { parentPort, workerData } from "node:worker_threads";
import type { Done, Job } from "./jobs.ts";
import { useNumbers } from "./numbers.ts";

// Node runs TypeScript, but only finds files by their full names. The rules
// leave out the extension, as Vite allows.
registerHooks({
	resolve: (specifier, context, next) =>
		next(/^\..*\/[^.]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});

const { jobs, numbers } = workerData as {
	jobs: { job: Job; index: number }[];
	numbers: unknown;
};
useNumbers(numbers);
// Only now, because these modules copy numbers as they load.
const { createFights, createMatches } = await import("./play.ts");
const playMatch = createMatches();
const playFight = createFights();

for (const { job, index } of jobs) {
	const done: Done =
		job.kind === "match"
			? { kind: "match", index, record: playMatch(job.level, job.seed) }
			: {
					kind: "fight",
					index,
					record: playFight(job.pairing, job.level, job.seed),
				};
	parentPort?.postMessage(done);
}
