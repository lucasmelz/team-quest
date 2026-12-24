import { randomHex } from "./randomHex";

// What this browser remembers about its player, in every Room.

const NAME = "team-quest-name";
const TOKEN = "team-quest-guest-token";

/** The name that the player typed last, or nothing yet. */
export const loadName = () => localStorage.getItem(NAME) ?? "";
export const saveName = (name: string) => localStorage.setItem(NAME, name);

/**
 * Tells a Host that it is the same browser as before. Only Hosts get it, so that
 * no other Guest can pass for this one.
 */
export const guestToken = (): string => {
	const kept = localStorage.getItem(TOKEN);
	if (kept) return kept;
	const token = randomHex(16);
	localStorage.setItem(TOKEN, token);
	return token;
};
