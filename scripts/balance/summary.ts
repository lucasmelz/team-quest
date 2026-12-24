import type { Difficulty } from "../../src/sim/bots.ts";
import type { HeroClass, Team, Tiebreak } from "../../src/sim/state.ts";
import { LEVELS, PAIRINGS, type Settings } from "./jobs.ts";
import type { FightRecord, MatchRecord } from "./play.ts";

const CLASSES = [
	"knight",
	"archer",
	"mage",
] as const satisfies readonly HeroClass[];

/** From 0 to 1, with the range that the true value is in 95% of the time. */
export type Share = { share: number; from: number; to: number };

/** The middle of some values, and the range of the middle 80% of them. */
export type Spread = { median: number; low: number; high: number };

/**
 * How often something happened. The range is Wilson's interval, which also
 * holds for few matches and for shares close to 0 or 1.
 */
export const shareOf = (count: number, all: number): Share => {
	if (all === 0) return { share: 0, from: 0, to: 1 };
	const z = 1.96;
	const share = count / all;
	const scale = 1 + z ** 2 / all;
	const middle = (share + z ** 2 / (2 * all)) / scale;
	const reach =
		(z / scale) *
		Math.sqrt((share * (1 - share)) / all + z ** 2 / (4 * all ** 2));
	return { share, from: middle - reach, to: middle + reach };
};

/** Null if there are no values. */
export const spreadOf = (values: readonly number[]): Spread | null => {
	if (values.length === 0) return null;
	const sorted = [...values].sort((one, other) => one - other);
	/** Between two values, it is partly one and partly the other. */
	const at = (part: number) => {
		const place = part * (sorted.length - 1);
		const below = sorted[Math.floor(place)] ?? 0;
		const above = sorted[Math.ceil(place)] ?? 0;
		return below + (above - below) * (place % 1);
	};
	return { median: at(0.5), low: at(0.1), high: at(0.9) };
};

const average = (values: readonly number[]) =>
	values.length === 0
		? 0
		: values.reduce((sum, value) => sum + value, 0) / values.length;

/** What some matches between equal teams have in common. */
export const summarizeMatches = (matches: readonly MatchRecord[]) => {
	const share = (test: (match: MatchRecord) => boolean) =>
		shareOf(matches.filter(test).length, matches.length);
	const wins = (team: Team) => share(({ result }) => result.winner === team);
	const byTime = (decidedBy: Tiebreak | null) =>
		share(
			({ result }) => result.end === "time" && result.decidedBy === decidedBy,
		);
	const heroes = matches.flatMap((match) => match.heroes);
	const upgrades = heroes.flatMap((hero) => hero.upgrades ?? []);
	const ofClass = (heroClass: HeroClass) => {
		const own = heroes.filter((hero) => hero.heroClass === heroClass);
		return {
			damage: average(own.map(({ damage }) => damage)),
			deaths: average(own.map(({ deaths }) => deaths)),
		};
	};
	return {
		wins: { blue: wins("blue"), red: wins("red") },
		draws: share(({ result }) => result.winner === null),
		minutes: spreadOf(matches.map(({ seconds }) => seconds / 60)),
		ends: {
			core: share(({ result }) => result.end === "core"),
			"core-health": byTime("core-health"),
			"tower-health": byTime("tower-health"),
			kills: byTime("kills"),
			nothing: byTime(null),
		},
		/** Per match, of both teams together. */
		fallenTowers: average(
			matches.map(
				({ buildings }) =>
					buildings.filter(({ kind, health }) => kind === "tower" && health <= 0)
						.length,
			),
		),
		upgrades: {
			/** How many matches were still going on at 10:00. */
			matches: matches.filter(({ heroes: [hero] }) => hero?.upgrades).length,
			afforded: spreadOf(upgrades.map(({ afforded }) => afforded)),
			bought: spreadOf(upgrades.map(({ bought }) => bought)),
		},
		classes: {
			knight: ofClass("knight"),
			archer: ofClass("archer"),
			mage: ofClass("mage"),
		},
	};
};

/** What some fights between the same two classes have in common. */
export const summarizeFights = (fights: readonly FightRecord[]) => ({
	/** Only of those that ended. */
	seconds: spreadOf(fights.flatMap(({ seconds }) => seconds ?? [])),
	unfinished: fights.filter(({ seconds }) => seconds === null).length,
	/** From 0 to 1, for each of the two classes. */
	wins: ([0, 1] as const).map((side) => {
		const won = fights.filter(({ winner }) => winner === side);
		return shareOf(won.length, fights.length).share;
	}),
});

const percent = (part: number) => `${Math.round(part * 100)}%`;
const showShare = ({ share, from, to }: Share) =>
	`${percent(share)} (${percent(from)} to ${percent(to)})`;
const showSpread = (
	spread: Spread | null,
	show: (value: number) => string,
) =>
	spread
		? `${show(spread.median)} (${show(spread.low)} to ${show(spread.high)})`
		: "none";
const showTime = (minutes: number) => {
	const seconds = Math.round(minutes * 60);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Lines up the columns of a table. An empty row is an empty line. */
const showTable = (rows: readonly (readonly string[])[]) => {
	const widths = [0, 1, 2, 3].map((column) =>
		Math.max(...rows.map((row) => row[column]?.length ?? 0)),
	);
	return rows.map((row) =>
		row
			.map((cell, column) => cell.padEnd(widths[column] ?? 0))
			.join("   ")
			.trimEnd(),
	);
};

/** The whole report, for a terminal. */
export const showReport = ({
	settings: { firstSeed, matches: count },
	matches,
	fights,
}: {
	settings: Settings;
	matches: readonly MatchRecord[];
	fights: readonly FightRecord[];
}): string => {
	const levels = LEVELS.map((level) =>
		summarizeMatches(matches.filter((match) => match.level === level)),
	);
	type Summary = (typeof levels)[number];
	const row = (name: string, show: (summary: Summary) => string) => [
		name,
		...levels.map(show),
	];
	const head = (name: string) => [name, ...LEVELS.map(capital)];
	const fightsOf = (level: Difficulty, [one, other]: readonly HeroClass[]) =>
		summarizeFights(
			fights.filter(
				(fight) =>
					fight.level === level &&
					fight.classes[0] === one &&
					fight.classes[1] === other,
			),
		);

	return [
		`${count} matches between six bots on each level, seeds ${firstSeed} to ${firstSeed + count - 1}.`,
		"After a share: where the true value is, with 95% certainty. After a median:",
		"the middle 80% of values.",
		"",
		...showTable([
			head("Matches"),
			row("Blue wins", ({ wins }) => showShare(wins.blue)),
			row("Red wins", ({ wins }) => showShare(wins.red)),
			row("Draws", ({ draws }) => showShare(draws)),
			row("Length", ({ minutes }) => showSpread(minutes, showTime)),
			row("Ended by a Core", ({ ends }) => showShare(ends.core)),
			row("At 12:00 by Core health", ({ ends }) =>
				showShare(ends["core-health"]),
			),
			row("  by Tower health", ({ ends }) => showShare(ends["tower-health"])),
			row("  by kills", ({ ends }) => showShare(ends.kills)),
			row("  by nothing", ({ ends }) => showShare(ends.nothing)),
			row("Towers fallen", ({ fallenTowers }) => fallenTowers.toFixed(1)),
			[],
			head("All upgrades, by price"),
			row("Matches that got to 10:00", ({ upgrades }) =>
				String(upgrades.matches),
			),
			row("Afforded by 10:00", ({ upgrades }) =>
				showSpread(upgrades.afforded, percent),
			),
			row("Bought by 10:00", ({ upgrades }) =>
				showSpread(upgrades.bought, percent),
			),
			[],
			head("Per Hero and match"),
			...CLASSES.flatMap((heroClass) => [
				row(`${capital(heroClass)}'s damage`, ({ classes }) =>
					classes[heroClass].damage.toFixed(0),
				),
				row(`${capital(heroClass)}'s deaths`, ({ classes }) =>
					classes[heroClass].deaths.toFixed(1),
				),
			]),
			[],
			head("Fights one on one"),
			...PAIRINGS.map((classes) => [
				classes.map(capital).join(" and "),
				...LEVELS.map((level) => {
					const { seconds, unfinished, wins } = fightsOf(level, classes);
					return [
						showSpread(seconds, (value) => value.toFixed(1)),
						wins.map(percent).join(" / "),
						...(unfinished > 0 ? [`${unfinished} never ended`] : []),
					].join(", ");
				}),
			]),
		]),
		"",
		"Afforded: all the gold that a Hero had earned, as a part of what all nine",
		"upgrades cost. Bought: what the bots had spent of it, on their trips home.",
		"Fights: seconds from the first damage to the death, then how often each of",
		"the two classes won. Both have the same tier in every slot, all four tiers",
		"equally often. They meet on an open field, and neither runs away.",
	].join("\n");
};
