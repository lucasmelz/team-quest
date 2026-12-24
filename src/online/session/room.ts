import type {
	HeroClass,
	HeroInput,
	MatchEvent,
	MatchState,
	Team,
} from "../../sim/state";

/** Someone in the Room, and the Hero they play. */
export type Player = {
	/** Also the id of their Hero. */
	id: number;
	team: Team;
	heroClass: HeroClass;
};

/**
 * Who plays what, in the order in which people come in. The Host is the first.
 * The teams take turns, so that two people play against each other.
 */
export const PLACES: readonly Player[] = [
	{ id: 0, team: "blue", heroClass: "knight" },
	{ id: 1, team: "red", heroClass: "knight" },
	{ id: 2, team: "blue", heroClass: "archer" },
	{ id: 3, team: "red", heroClass: "archer" },
	{ id: 4, team: "blue", heroClass: "mage" },
	{ id: 5, team: "red", heroClass: "mage" },
];

/** Why someone isn't in the Room, or not any more. */
export type RoomProblem =
	/** The PeerJS server didn't answer, or the two browsers can't connect. */
	| "could-not-connect"
	/** No Host has this Room's id. */
	| "not-found"
	/** The Host has another version of the game. */
	| "version"
	| "full"
	/** A match is on, and nobody can come in before it is over. */
	| "started"
	/** The Host left, or the connection to them is gone. */
	| "host-lost";

/** Everything that the Room's page shows. */
export type RoomState =
	| { phase: "connecting" }
	| { phase: "lobby"; players: readonly Player[]; playerId: number }
	| {
			phase: "match";
			players: readonly Player[];
			playerId: number;
			/** Counts the Room's matches from 1. */
			match: number;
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
	/** Only the Host has these. */
	host: {
		/** Starts a match with everyone in the Room. */
		start: () => void;
		/** Takes everyone back to the lobby. */
		endMatch: () => void;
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
