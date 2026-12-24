// Plays many matches between bots and reports how balanced they were. Run by
// hand with `npm run balance`, never in CI. See README.md for its options.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { balance } from "../../src/sim/balance.ts";
import { type Settings, jobsOf, playJobs } from "./jobs.ts";
import { type Numbers, differences } from "./numbers.ts";
import type { FightRecord, MatchRecord } from "./play.ts";
import { showReport } from "./summary.ts";

/** Everything that a report saves, and that it takes to repeat it. */
type Report = {
	settings: Settings;
	numbers: Numbers;
	matches: MatchRecord[];
	fights: FightRecord[];
};

const { values } = parseArgs({
	options: {
		matches: { type: "string", default: "200" },
		fights: { type: "string", default: "25" },
		seed: { type: "string", default: "1" },
		repeat: { type: "string" },
	},
});

const wholeNumber = (name: string, text: string) => {
	const number = Number(text);
	if (!Number.isInteger(number) || number < 1) {
		throw new Error(`--${name} has to be a whole number from 1, not ${text}`);
	}
	return number;
};

const play = async (settings: Settings, numbers: Numbers): Promise<Report> => {
	const jobs = jobsOf(settings);
	const isWatched = process.stdout.isTTY;
	const played = await playJobs(jobs, numbers, (done) => {
		if (isWatched) process.stdout.write(`\r${done} of ${jobs.length} played `);
	});
	if (isWatched) process.stdout.write("\n\n");
	return { settings, numbers, ...played };
};

const repeat = async (file: string) => {
	const saved = JSON.parse(readFileSync(file, "utf8")) as Report;
	const changed = differences(saved.numbers, balance);
	if (changed.length > 0) {
		console.log("With the report's own numbers. Since then, these changed:");
		for (const change of changed) console.log(`  ${change}`);
		console.log();
	}
	const again = await play(saved.settings, saved.numbers);
	console.log(showReport(again));
	const isSame =
		isDeepStrictEqual(again.matches, saved.matches) &&
		isDeepStrictEqual(again.fights, saved.fights);
	console.log(
		isSame
			? "\nEvery match and fight went the same way again."
			: "\nSome went another way, so the rules, the bots or the map have changed.",
	);
	if (!isSame) process.exitCode = 1;
};

const report = async () => {
	const made = await play(
		{
			firstSeed: wholeNumber("seed", values.seed),
			matches: wholeNumber("matches", values.matches),
			fights: wholeNumber("fights", values.fights),
		},
		balance,
	);
	console.log(showReport(made));
	const folder = join(import.meta.dirname, "../../balance-reports");
	mkdirSync(folder, { recursive: true });
	const time = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
	const file = join(folder, `${time}.json`);
	writeFileSync(file, `${JSON.stringify(made, null, "\t")}\n`);
	console.log(`\nSaved with its seeds and numbers. To repeat it:`);
	console.log(
		`npm run balance -- --repeat ${relative(process.cwd(), file)}`,
	);
};

await (values.repeat === undefined ? report() : repeat(values.repeat));
