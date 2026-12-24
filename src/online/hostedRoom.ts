import { randomHex } from "./randomHex";

// Which Room this tab hosts. It is apart from the rest of the Room's code, so
// that the start menu can open a Room without loading PeerJS.

const KEY = "team-quest-hosted-room";

type HostedRoom = {
	/** Also the Host's id on the PeerJS server. */
	id: string;
	/**
	 * Proves to the PeerJS server that the id is this tab's, so that a refresh
	 * gets it back at once. Whoever has it could take the Room over.
	 */
	token: string;
};

/**
 * Makes this tab the Host of a new Room, and returns its id. Any other tab that
 * opens the Room is a Guest, even in the same browser.
 */
export const hostNewRoom = (): string => {
	const room: HostedRoom = {
		id: `teamquest-${randomHex(8)}`,
		token: randomHex(16),
	};
	sessionStorage.setItem(KEY, JSON.stringify(room));
	return room.id;
};

/** The token of a Room that this tab hosts, or null if it doesn't. */
export const hostToken = (id: string): string | null => {
	const kept = sessionStorage.getItem(KEY);
	if (!kept) return null;
	const room = JSON.parse(kept) as HostedRoom;
	return room.id === id ? room.token : null;
};
