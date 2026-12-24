import { type TiledMap, laneMapFromTiled } from "../sim/tiledMap";
import { browserClock as clock } from "./browserClock";
import { hostToken } from "./hostedRoom";
import { createGuestTransport, createHostTransport } from "./peer/peerNetwork";
import { createGuestSession } from "./session/guestSession";
import { createHostSession } from "./session/hostSession";
import type { RoomSession } from "./session/room";
import { startTicking } from "./startTicking";

const loadMap = async () => {
	const response = await fetch("assets/lane-map.json");
	if (!response.ok) throw new Error(`The map didn't load: ${response.status}`);
	return laneMapFromTiled((await response.json()) as TiledMap);
};

/** Enters a Room: as its Host in the tab that opened it, or else as a Guest. */
export const openRoom = async (id: string): Promise<RoomSession> => {
	const token = hostToken(id);
	if (token === null) {
		return createGuestSession({ transport: createGuestTransport(id), clock });
	}
	return createHostSession({
		map: await loadMap(),
		transport: createHostTransport({ id, token }),
		clock,
		startTicking,
		createSeed: () => Date.now(),
	});
};
