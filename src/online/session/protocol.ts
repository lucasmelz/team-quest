import type { MatchEvent } from "../../sim/state";
import type { Player } from "./room";

/**
 * Raise this whenever a message, the state or an input changes, or the rules in
 * a way that shows. People with different numbers can't play together.
 */
export const PROTOCOL_VERSION = 1;

/**
 * From a Guest, over the events channel. Never change this message, so that
 * every version understands it.
 */
export type GuestMessage = { type: "hello"; version: number };

/** From the Host, over the events channel. */
export type HostMessage =
	/**
	 * Instead of letting the Guest in. The connection closes next. Never change
	 * this one either.
	 */
	| { type: "refused"; reason: "version" | "full" | "started" }
	/** Everything about the Room, after every change. */
	| {
			type: "room";
			/** The Guest's own place. */
			playerId: number;
			players: readonly Player[];
			/** The number of the match that is on, or null in the lobby. */
			match: number | null;
	  }
	/** What happened in one step, as far as a state doesn't show it. */
	| {
			type: "events";
			match: number;
			step: number;
			events: readonly MatchEvent[];
	  };

/**
 * A message from a Guest, or null if it is none. Anyone with the link can send
 * anything.
 */
export const readGuestMessage = (message: unknown): GuestMessage | null => {
	if (typeof message !== "object" || message === null) return null;
	const { type, version } = message as Record<string, unknown>;
	if (type !== "hello") return null;
	return { type, version: typeof version === "number" ? version : NaN };
};

/** Whether Guests need to hear of it. They see everything else in the state. */
export const isSentToGuests = ({ type }: MatchEvent) =>
	type === "fireball-exploded" || type === "ability-used";
