import type { Player } from "../online/session/room";
import { fits, peopleIn } from "../online/session/seating";
import { TEAMS, TEAM_SIZES, type TeamSize } from "../sim/seats";
import { joinWords, sizeName, teamNames } from "./names";

/** Which Heroes are in the match. */
export const aboutTeams: Record<TeamSize, string> = {
	1: "Each team has one Hero, so two classes are left out.",
	2: "Each team has two Heroes, so one class is left out.",
	3: "Bots play the Heroes that nobody picks.",
};

/** Why some team sizes can't be picked now, or nothing if they all can. */
export const sizeProblem = (players: readonly Player[]) => {
	const tooSmall = TEAM_SIZES.filter((size) => !fits(players, size));
	const reasons = TEAMS.filter(
		(team) => peopleIn(players, team) > (tooSmall[0] ?? Infinity),
	).map((team) => `${teamNames[team]} has ${peopleIn(players, team)} people`);
	return tooSmall.length > 0
		? `${joinWords(tooSmall.map(sizeName))} ${tooSmall.length > 1 ? "are" : "is"} too small: ${joinWords(reasons)}.`
		: null;
};

export const WAITING = "Waiting for the Host to start the match.";
