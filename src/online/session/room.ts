import type { Difficulty } from "../../sim/bots";
import type { BotOrder, TeamSize } from "../../sim/seats";
import type { HeroInput, MatchEvent, MatchState } from "../../sim/state";

/** Someone in the Room. */
export type Player = {
	/** Stays the same for as long as they are in the Room. The Host has 0. */
	id: number;
	/** As they typed it, or empty if they haven't yet. */
	name: string;
	/** The id of their Seat, and so of their Hero. */
	seat: number;
};

/** What the Host picks for every match. */
export type Settings = {
	teamSize: TeamSize;
	difficulty: Difficulty;
	/** Decides which classes bots play in teams of fewer than three. */
	botOrder: BotOrder;
};

/** The most characters that a name can have. */
export const NAME_LENGTH = 16;

/** Makes a name fit to show, whatever another browser sent. */
export const cleanName = (name: string) => {
	const visible = name.replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim();
	return [...visible].slice(0, NAME_LENGTH).join("").trim();
};

/** Why someone isn't in the Room, or not any more. */
export type RoomProblem =
	/** The PeerJS server didn't answer, or the two browsers can't connect. */
	| "could-not-connect"
	/** No Host has this Room's id. */
	| "not-found"
	/** The Host has another version of the game. */
	| "version"
	/** Both teams have all the people that their size allows. */
	| "full"
	/** The same browser plays on in another tab. */
	| "elsewhere"
	/** By the Host, for good. */
	| "removed"
	/** The Host left, or the connection to them is gone. */
	| "host-lost";

/** Everything that the Room's page shows. */
export type RoomState =
	| { phase: "connecting" }
	| {
			phase: "lobby";
			players: readonly Player[];
			/** The player's own id. */
			playerId: number;
			settings: Settings;
	  }
	/** A match is on, and the player can take over one of its Heroes. */
	| {
			phase: "choosing";
			/** Everyone who has a Hero. */
			players: readonly Player[];
			playerId: number;
			/** The Seats whose Heroes bots play now. */
			bots: readonly number[];
			/** Those of them that the player can take. */
			open: readonly number[];
	  }
	| {
			phase: "match";
			players: readonly Player[];
			playerId: number;
			/** Counts the Room's matches from 1. */
			match: number;
			/**
			 * The Seats whose Heroes bots play now. That can be the Seat of a player
			 * who is away.
			 */
			bots: readonly number[];
			isPaused: boolean;
	  }
	| { phase: "closed"; problem: RoomProblem };

/** What to draw at one moment of a match. */
export type Shown = {
	state: MatchState;
	/** What has happened since the last time, to be shown once. */
	events: readonly MatchEvent[];
};

/** One browser's part in a Room, as its page and its game use it. */
export type RoomSession = {
	/** The same object until something changes. */
	getState: () => RoomState;
	/** Calls `listener` after every change. Returns a way to stop that. */
	subscribe: (listener: () => void) => () => void;
	/** What to draw now, or nothing while no state of the match is here. */
	look: () => Shown | null;
	/** What the player's Hero does from now on. */
	control: (input: HeroInput) => void;
	/**
	 * Asks for another Seat, or during a match for the Hero of a bot. Whoever asks the Host first gets it, and nothing
	 * happens if it isn't free any more.
	 */
	sit: (seat: number) => void;
	/** Changes the player's name for everyone. */
	rename: (name: string) => void;
	/** Only the Host has these. */
	host: {
		/** Nothing happens if there are too many people for that size. */
		setTeamSize: (teamSize: TeamSize) => void;
		setDifficulty: (difficulty: Difficulty) => void;
		/** Gives a bot the next class of its team that is left out. */
		swapBot: (seat: number) => void;
		/** Sends a Guest away, whose browser can't come back to this Room. */
		remove: (playerId: number) => void;
		/** Starts a match with everyone in the Room, and bots for the rest. */
		start: () => void;
		/** Takes everyone back to the lobby, in the same Seats. */
		endMatch: () => void;
		/**
		 * Stops a match, or lets it go on. Only someone who is alone in the Room can
		 * stop it, and it goes on by itself when anyone comes in.
		 */
		setPaused: (isPaused: boolean) => void;
	} | null;
	/** Leaves the network for good. The others hear of it at once. */
	leave: () => void;
};

/** Keeps a Room's state for whoever listens. */
export const createRoomStore = () => {
	let state: RoomState = { phase: "connecting" };
	const listeners = new Set<() => void>();
	return {
		getState: () => state,
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		set: (next: RoomState) => {
			state = next;
			for (const listener of [...listeners]) listener();
		},
	};
};
