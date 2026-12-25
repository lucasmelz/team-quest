import { GEAR_SLOTS } from "../../sim/gear";
import type { GearSlot, MatchEvent } from "../../sim/state";
import type { Pause, Player, Settings } from "./room";

/**
 * Raise this whenever a message, the state or an input changes, or the rules in
 * a way that shows. People with different numbers can't play together.
 */
export const PROTOCOL_VERSION = 10;

/** From a Guest, over the events channel. */
export type GuestMessage =
	/**
	 * The first one. Other versions have to understand it too, so never change
	 * its type or its version. `token` tells the Host that it is the same browser
	 * as before.
	 */
	| { type: "hello"; version: number; name: string; token: string }
	/** Asks for another Seat, or during a match for the Hero of a bot. */
	| { type: "sit"; seat: number }
	| { type: "rename"; name: string }
	/** Buys the next tier for one slot. It is ignored if the rules don't allow it. */
	| { type: "buy"; slot: GearSlot }
	/** Only says that they are still there. */
	| { type: "ping" };

/** From the Host, over the events channel. */
export type HostMessage =
	/**
	 * Instead of letting the Guest in, or to send them away. The connection closes
	 * next. Other versions have to understand this one too.
	 */
	| {
			type: "refused";
			reason: "version" | "full" | "removed" | "elsewhere" | "ended";
	  }
	/** Everything about the Room, after every change. */
	| {
			type: "room";
			/** The Guest's own id. */
			playerId: number;
			players: readonly Player[];
			settings: Settings;
			/** The match that is on, or null in the lobby. */
			match: {
				number: number;
				/** The Seats whose Heroes bots play now. */
				bots: readonly number[];
				pause: Pause | null;
			} | null;
	  }
	/** Instead of `room`, for someone who has no Hero in the match yet. */
	| {
			type: "choose";
			playerId: number;
			players: readonly Player[];
			bots: readonly number[];
			/** The Seats that they can take. */
			open: readonly number[];
	  }
	/** What happened in one step, for sounds and effects. */
	| {
			type: "events";
			match: number;
			step: number;
			events: readonly MatchEvent[];
	  }
	/** Only says that the Host is still there. */
	| { type: "ping" };

/**
 * A message from a Guest, or null if it is none. Anyone with the link can send
 * anything.
 */
export const readGuestMessage = (message: unknown): GuestMessage | null => {
	if (typeof message !== "object" || message === null) return null;
	const { type, version, name, token, seat, slot } = message as Record<
		string,
		unknown
	>;
	const text = (value: unknown) => (typeof value === "string" ? value : "");
	switch (type) {
		case "ping":
			return { type };
		case "hello":
			return {
				type,
				version: typeof version === "number" ? version : NaN,
				name: text(name),
				token: text(token),
			};
		case "sit":
			return typeof seat === "number" ? { type, seat } : null;
		case "rename":
			return { type, name: text(name) };
		case "buy": {
			const known = GEAR_SLOTS.find((each) => each === slot);
			return known ? { type, slot: known } : null;
		}
		default:
			return null;
	}
};

/**
 * Whether Guests need to hear of it, for its sound or because the state doesn't
 * show it. Nothing of theirs uses the others.
 */
export const isSentToGuests = ({ type }: MatchEvent) =>
	type !== "shot-fired" && type !== "hero-respawned";
