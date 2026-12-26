import type { Player, RoomSession, RoomState } from "../online/session/room";
import { canMoveTo, lineUp, swapFor } from "../online/session/seating";
import { SEATS, type Seat } from "../sim/seats";
import type { Team } from "../sim/state";
import { classNames, playerName, teamNames } from "./names";

// What a lobby shows of each Hero, on a computer and on a phone.

/** What else the Host can do with a Hero. */
export type HeroAction = {
	kind: "remove" | "swap";
	/** For screen readers. */
	label: string;
	title: string;
	onAct: () => void;
};

export type HeroOption = {
	seat: Seat;
	/** Who plays it, or why nobody does. */
	status: string;
	isOwn: boolean;
	/** Nobody plays it, and the player can't take it now. */
	isClosed: boolean;
	/** The Hero isn't in the match. */
	isLeftOut: boolean;
	/** Takes the Hero. Without it, the player can't. */
	onTake?: (() => void) | undefined;
	action?: HeroAction | undefined;
};

const heroName = ({ team, heroClass }: Seat) =>
	`${teamNames[team]} ${classNames[heroClass]}`;

/** What a screen reader says for the whole card. */
export const labelOf = ({
	seat,
	status,
	onTake,
}: Pick<HeroOption, "seat" | "status" | "onTake">) =>
	`${onTake ? "Play as " : ""}${heroName(seat)}: ${status}`;

export const ofTeam = (options: readonly HeroOption[], team: Team) =>
	options.filter(({ seat }) => seat.team === team);

type Lobby = Pick<
	RoomState & { phase: "lobby" },
	"players" | "playerId" | "settings"
> & {
	onSit: (seat: number) => void;
	/** What only the Host can do, or null for a Guest. */
	host: RoomSession["host"];
};

/** Before a match: everyone can take a free Hero, on a team with room. */
export const optionsInLobby = ({
	players,
	playerId,
	settings,
	onSit,
	host,
}: Lobby): HeroOption[] => {
	const inMatch = lineUp(players, settings);

	const actionFor = (
		seat: Seat,
		player: Player | undefined,
	): HeroAction | undefined => {
		if (!host) return undefined;
		if (player) {
			if (player.id === playerId) return undefined;
			const label = `Remove ${playerName(player)}`;
			const onAct = () => host.remove(player.id);
			return { kind: "remove", label, title: label, onAct };
		}
		const other = SEATS.find(
			({ id }) => id === swapFor(players, settings, seat.id),
		);
		if (!other) return undefined;
		const otherClass = classNames[other.heroClass];
		return {
			kind: "swap",
			label: `Swap the bot's ${heroName(seat)} for the ${otherClass}`,
			title: `Swap for the ${otherClass}`,
			onAct: () => host.swapBot(seat.id),
		};
	};

	return SEATS.map((seat) => {
		const { id } = seat;
		const player = players.find((each) => each.seat === id);
		const isOwn = player?.id === playerId;
		const isFree = canMoveTo(players, settings.teamSize, playerId, id);
		const isBot = !player && inMatch.some((each) => each.id === id);
		const status = isOwn
			? "You"
			: player
				? playerName(player)
				: isBot
					? "Bot"
					: isFree
						? "Left out"
						: "Team full";
		return {
			seat,
			status,
			isOwn,
			isClosed: !player && !isFree,
			isLeftOut: !player && !isBot,
			onTake: isFree ? () => onSit(id) : undefined,
			action: actionFor(seat, player),
		};
	});
};

type RunningMatch = Pick<
	RoomState & { phase: "choosing" },
	"players" | "bots" | "open"
> & { onSit: (seat: number) => void };

/**
 * During a match: the Heroes that bots play can be taken over. Smaller teams
 * don't have all three.
 */
export const optionsInMatch = ({
	players,
	bots,
	open,
	onSit,
}: RunningMatch): HeroOption[] =>
	SEATS.flatMap((seat) => {
		const { id } = seat;
		const player = players.find((each) => each.seat === id);
		if (!player && !bots.includes(id)) return [];
		const isOpen = open.includes(id);
		return {
			seat,
			status: isOpen ? "Bot" : player ? playerName(player) : "Reserved",
			isOwn: false,
			isClosed: !isOpen && !player,
			isLeftOut: false,
			onTake: isOpen ? () => onSit(id) : undefined,
		};
	});

/** Whether a Hero is kept for a player who may come back. */
export const hasReserved = (options: readonly HeroOption[]) =>
	options.some(({ isClosed }) => isClosed);

export const MATCH_IS_ON =
	"The match is on. Take over a Hero that a bot is playing.";
export const ABOUT_RESERVED =
	"A reserved Hero is kept for a minute, in case its player comes back.";
