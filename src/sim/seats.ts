import type { MatchMap, MatchSetup } from "./simulation";
import type { HeroClass, Team } from "./state";

/** A place in the match for a player or a bot. */
export type Seat = {
	/** Also the id of its Hero. */
	id: number;
	team: Team;
	heroClass: HeroClass;
};

/** How many Heroes each team has. */
export type TeamSize = 1 | 2 | 3;

export const TEAM_SIZES: readonly TeamSize[] = [1, 2, 3];
export const TEAMS: readonly Team[] = ["blue", "red"];
const CLASSES: readonly HeroClass[] = ["knight", "archer", "mage"];

/** All six, Blue first. */
export const SEATS: readonly Seat[] = TEAMS.flatMap((team, teamIndex) =>
	CLASSES.map((heroClass, index) => ({
		id: teamIndex * CLASSES.length + index,
		team,
		heroClass,
	})),
);

/** The ids of all Seats, with the ones that bots take first at the front. */
export type BotOrder = readonly number[];

/** For each team, a Knight, then an Archer, then a Mage. */
export const FIRST_BOT_ORDER: BotOrder = SEATS.map(({ id }) => id);

/**
 * The Seats of a match in which people have taken some. Bots fill each team up
 * to its size.
 */
export const fillTeams = (
	taken: readonly number[],
	teamSize: TeamSize,
	botOrder: BotOrder = FIRST_BOT_ORDER,
): readonly Seat[] =>
	TEAMS.flatMap((team) => {
		const seats = SEATS.filter((seat) => seat.team === team);
		const isTaken = ({ id }: Seat) => taken.includes(id);
		const people = seats.filter(isTaken);
		const bots = seats
			.filter((seat) => !isTaken(seat))
			.sort((a, b) => botOrder.indexOf(a.id) - botOrder.indexOf(b.id))
			.slice(0, Math.max(teamSize - people.length, 0));
		return seats.filter((seat) => [...people, ...bots].includes(seat));
	});

/** A Hero for each Seat, at the spawns of its team. */
export const placeHeroes = (
	{ teams }: MatchMap,
	seats: readonly Seat[] = SEATS,
): MatchSetup["heroes"] =>
	TEAMS.flatMap((team) =>
		seats
			.filter((seat) => seat.team === team)
			.map((seat, index) => {
				const { spawns } = teams[team];
				const spawn = spawns[index % spawns.length];
				if (!spawn) throw new Error(`${team} has no spawn`);
				return { ...seat, ...spawn };
			}),
	);
