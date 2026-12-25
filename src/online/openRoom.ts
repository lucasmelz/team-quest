import { createBots } from "../sim/bots";
import { type TiledMap, laneMapFromTiled } from "../sim/tiledMap";
import { browserClock as clock } from "./browserClock";
import {
	keepRemoved,
	readHostedRoom,
	readSavedRoom,
	saveRoom,
} from "./hostedRoom";
import { createGuestTransport, createHostTransport } from "./peer/peerNetwork";
import { guestToken, loadName } from "./profile";
import { createGuestSession } from "./session/guestSession";
import { createHostSession } from "./session/hostSession";
import { type Trouble, withTrouble } from "./session/poorConnection";
import type { RoomSession } from "./session/room";
import { startTicking } from "./startTicking";

const loadMap = async () => {
	const response = await fetch("assets/lane-map.json");
	if (!response.ok) throw new Error(`The map didn't load: ${response.status}`);
	return laneMapFromTiled((await response.json()) as TiledMap);
};

/** Changes the connection of a Guest, to try something out. */
type TryOut = {
	/** Makes it worse. */
	trouble: Trouble | null;
	/** Lets it go only through the relay. */
	onlyRelay: boolean;
};

/** Enters a Room: as its Host in the tab that opened it, or else as a Guest. */
export const openRoom = async (
	id: string,
	{ trouble, onlyRelay }: TryOut = { trouble: null, onlyRelay: false },
): Promise<RoomSession> => {
	const name = loadName();
	const hosted = readHostedRoom(id);
	const map = await loadMap();
	if (!hosted) {
		const transport = createGuestTransport(id, onlyRelay);
		return createGuestSession({
			transport: trouble ? withTrouble(transport, clock, trouble) : transport,
			clock,
			map,
			name,
			token: guestToken(),
		});
	}
	return createHostSession({
		map,
		bots: createBots(map),
		transport: createHostTransport(hosted),
		clock,
		startTicking,
		createSeed: () => Date.now(),
		name,
		removed: hosted.removed,
		onRemoved: (token) => keepRemoved(id, token),
		saved: readSavedRoom(id),
		onSave: (room) => saveRoom(id, room),
	});
};
