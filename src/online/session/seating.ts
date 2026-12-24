import {
	type BotOrder,
	SEATS,
	TEAMS,
	type TeamSize,
	fillTeams,
} from "../../sim/seats";
import type { Team } from "../../sim/state";
import type { Player, Settings } from "./room";

// Who may sit where in the lobby. The Host decides with these, and every
// lobby shows what they allow.

type Seated = Pick<Player, "id" | "seat">;

/** How many people a team has. */
export const peopleIn = (players: readonly Seated[], team: Team) =>
	players.filter(
		({ seat }) => SEATS.find(({ id }) => id === seat)?.team === team,
	).length;

/** Whether a Seat is free, on a team that has room for one more. */
export const isOpen = (
	players: readonly Seated[],
	teamSize: TeamSize,
	seat: number,
) => {
	const team = SEATS.find(({ id }) => id === seat)?.team;
	return (
		team !== undefined &&
		players.every((player) => player.seat !== seat) &&
		peopleIn(players, team) < teamSize
	);
};

/** Whether someone in the Room can move to a Seat. */
export const canMoveTo = (
	players: readonly Seated[],
	teamSize: TeamSize,
	playerId: number,
	seat: number,
) => {
	const others = players.filter(({ id }) => id !== playerId);
	const isTheirs = players.some(
		(player) => player.id === playerId && player.seat === seat,
	);
	return !isTheirs && isOpen(others, teamSize, seat);
};

/**
 * The Seat for someone who comes in, on the team with fewer people, or nothing
 * if the Room is full.
 */
export const seatForNext = (
	players: readonly Seated[],
	teamSize: TeamSize,
): number | undefined => {
	const [team] = [...TEAMS].sort(
		(a, b) => peopleIn(players, a) - peopleIn(players, b),
	);
	return SEATS.find(
		(seat) => seat.team === team && isOpen(players, teamSize, seat.id),
	)?.id;
};

/** The Seats that are in the next match, for people and for bots. */
export const lineUp = (
	players: readonly Seated[],
	{ teamSize, botOrder }: Pick<Settings, "teamSize" | "botOrder">,
) =>
	fillTeams(
		players.map(({ seat }) => seat),
		teamSize,
		botOrder,
	);

/**
 * The Seat that a bot would swap its own for: the next one of its team that is
 * left out of the match. Nothing if there is none, or no bot in that Seat.
 */
export const swapFor = (
	players: readonly Seated[],
	settings: Pick<Settings, "teamSize" | "botOrder">,
	botSeat: number,
): number | undefined => {
	const inMatch = lineUp(players, settings);
	const bot = inMatch.find(({ id }) => id === botSeat);
	if (!bot || players.some(({ seat }) => seat === botSeat)) return undefined;
	const leftOut = SEATS.filter(
		(seat) => seat.team === bot.team && !inMatch.includes(seat),
	);
	return (leftOut.find(({ id }) => id > botSeat) ?? leftOut[0])?.id;
};

/** Lets two Seats trade places in the order in which bots take them. */
export const withSwap = (order: BotOrder, one: number, other: number) =>
	order.map((id) => (id === one ? other : id === other ? one : id));

/** Whether the people who are there fit into teams of that size. */
export const fits = (players: readonly Seated[], teamSize: TeamSize) =>
	TEAMS.every((team) => peopleIn(players, team) <= teamSize);
