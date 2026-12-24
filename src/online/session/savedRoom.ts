import type { MatchState } from "../../sim/state";
import type { Player, Settings } from "./room";

/** What a Host keeps of a Room, to go on with it after a refresh. Plain data. */
export type SavedRoom = {
	/** The protocol version. Another one can't make sense of the rest. */
	version: number;
	/** How many people have come in, which gives the next one their id. */
	people: number;
	/** How many matches the Room has had. */
	matches: number;
	settings: Settings;
	host: Player;
	guests: readonly {
		player: Player;
		token: string;
		/** For how long they had been away, in ms, or null if they were there. */
		goneFor: number | null;
	}[];
	match: {
		state: MatchState;
		/** Whether the Host had stopped it with Esc. */
		isPaused: boolean;
	} | null;
};

/** The Room as it was last saved. One that has ended can't go on. */
export type LastSave = {
	room: SavedRoom | "ended";
	/** How long ago that was, in ms. */
	age: number;
};
