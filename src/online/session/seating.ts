import { SEATS, TEAMS, type TeamSize } from "../../sim/seats";
import type { Team } from "../../sim/state";
import type { Player } from "./room";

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

/** Whether the people who are there fit into teams of that size. */
export const fits = (players: readonly Seated[], teamSize: TeamSize) =>
	TEAMS.every((team) => peopleIn(players, team) <= teamSize);
