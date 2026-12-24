import { randomHex } from "./randomHex";
import type { LastSave, SavedRoom } from "./session/savedRoom";

// Which Room this tab hosts. It is apart from the rest of the Room's code, so
// that the start menu can open a Room without loading PeerJS.

const KEY = "team-quest-hosted-room";
/** Apart from the rest, because it changes every second. */
const SAVE_KEY = "team-quest-saved-room";

type HostedRoom = {
	/** Also the Host's id on the PeerJS server. */
	id: string;
	/**
	 * Proves to the PeerJS server that the id is this tab's, so that a refresh
	 * gets it back at once. Whoever has it could take the Room over.
	 */
	token: string;
	/** The tokens of Guests who can't come back, even after a refresh. */
	removed: readonly string[];
};

const save = (room: HostedRoom) =>
	sessionStorage.setItem(KEY, JSON.stringify(room));

/**
 * Makes this tab the Host of a new Room, and returns its id. Any other tab that
 * opens the Room is a Guest, even in the same browser.
 */
export const hostNewRoom = (): string => {
	const room: HostedRoom = {
		id: `teamquest-${randomHex(8)}`,
		token: randomHex(16),
		removed: [],
	};
	save(room);
	return room.id;
};

/** What this tab knows about a Room, or null if it isn't its Host. */
export const readHostedRoom = (id: string): HostedRoom | null => {
	const kept = sessionStorage.getItem(KEY);
	if (!kept) return null;
	// A Room from before Guests could be removed has no list of them.
	const room = { removed: [], ...(JSON.parse(kept) as Partial<HostedRoom>) };
	return room.id === id ? (room as HostedRoom) : null;
};

/** Remembers a Guest who was removed from a Room that this tab hosts. */
export const keepRemoved = (id: string, token: string) => {
	const room = readHostedRoom(id);
	if (room) save({ ...room, removed: [...room.removed, token] });
};

/** `at` is the time of day in ms, which goes on while the page is closed. */
type Save = { id: string; at: number; room: SavedRoom | "ended" };

/** Keeps how a Room is now, for this tab to go on with it after a refresh. */
export const saveRoom = (id: string, room: SavedRoom | "ended") => {
	const save: Save = { id, at: Date.now(), room };
	sessionStorage.setItem(SAVE_KEY, JSON.stringify(save));
};

/** The Room as this tab saved it last, or null if it never did. */
export const readSavedRoom = (id: string): LastSave | null => {
	const kept = sessionStorage.getItem(SAVE_KEY);
	if (!kept) return null;
	const save = JSON.parse(kept) as Save;
	return save.id === id
		? { room: save.room, age: Date.now() - save.at }
		: null;
};
