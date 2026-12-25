import { type DataConnection, Peer } from "peerjs";
import { browserClock as clock } from "../browserClock";
import {
	CLOSE_AFTER,
	LOST_AFTER,
	RELAY_GIVE_UP_AFTER,
	channels,
	roomTimeouts,
	signallingServer,
	stunServers,
} from "../config";
import { randomHex } from "../randomHex";
import { createTimer } from "../session/clock";
import type {
	Connection,
	ConnectionHandlers,
	GuestTransport,
	HostTransport,
	SignallingHandlers,
} from "../session/transport";
import { createIceServers } from "./iceServers";

// A Room's network over PeerJS. Only a Room loads this, so that nothing else
// has to wait for PeerJS.

/**
 * Metered's TURN relay, for two browsers that can't reach each other directly.
 * Both values are set when the site is built, see the README. Everyone can read
 * them there. The key only opens one relay credential, and is never the secret
 * key of the account. Without them, a Room has only the STUN servers.
 */
const meteredRelay = {
	domain: import.meta.env.VITE_METERED_DOMAIN as string | undefined,
	apiKey: import.meta.env.VITE_METERED_API_KEY as string | undefined,
};

type Channel = keyof typeof channels;
/** The two PeerJS connections that make up one of ours. */
type Pair = Record<Channel, DataConnection>;

type Wired = {
	connection: Connection;
	/** Tells the owner that it never opened. */
	fail: (reason: "host-missing" | "unreachable") => void;
	/** Closes it at once, whatever is still on its way, and tells nobody. */
	drop: () => void;
};

/** Makes one connection of a pair. It is open while both of them are. */
const wire = (pair: Pair, handlers: ConnectionHandlers): Wired => {
	const both = [pair.events, pair.state];
	let isOpen = false;
	let isOver = false;
	/** What came before both were open. */
	let early: (() => void)[] = [];
	const interrupted = createTimer(clock);

	const finish = (tell: () => void) => {
		if (isOver) return;
		isOver = true;
		interrupted.stop();
		for (const each of both) each.close();
		tell();
	};
	const lost = () =>
		finish(() => (isOpen ? handlers.close() : handlers.fail("unreachable")));
	const receive = (tell: () => void) => {
		if (isOver) return;
		if (isOpen) tell();
		else early.push(tell);
	};

	pair.events.on("data", (message) => receive(() => handlers.event(message)));
	pair.state.on("data", (bytes) =>
		receive(() => handlers.state(bytes as ArrayBuffer)),
	);
	for (const each of both) {
		each.on("open", () => {
			if (isOver || isOpen || !both.every(({ open }) => open)) return;
			isOpen = true;
			handlers.open();
			for (const tell of early) tell();
			early = [];
		});
		each.on("close", lost);
		each.on("error", () => {
			// Once open, an error that matters also closes the connection.
			if (!isOpen) lost();
		});
		each.on("iceStateChanged", () => {
			// The browser may take half a minute to give up on it.
			const isInterrupted = both.some(
				({ peerConnection }) =>
					peerConnection?.iceConnectionState === "disconnected",
			);
			if (!isInterrupted) interrupted.stop();
			else if (!interrupted.running) interrupted.start(LOST_AFTER, lost);
		});
	}

	return {
		connection: {
			sendEvent: (message) => {
				if (isOpen && !isOver) void pair.events.send(message);
			},
			sendState: (bytes) => {
				if (isOpen && !isOver) void pair.state.send(bytes);
			},
			get backlog() {
				return pair.state.dataChannel?.bufferedAmount ?? 0;
			},
			close: () => {
				if (isOver) return;
				isOver = true;
				interrupted.stop();
				// PeerJS drops what it hasn't sent yet when it closes.
				const closeBoth = () => {
					for (const each of both) each.close();
				};
				if (isOpen) clock.setTimeout(closeBoth, CLOSE_AFTER);
				else closeBoth();
			},
		},
		fail: (reason) => finish(() => handlers.fail(reason)),
		drop: () => finish(() => {}),
	};
};

/** The settings of every connection. It takes a moment to get them. */
type GetConnectionSettings = () => Promise<RTCConfiguration>;

const createConnectionSettings = (
	/** Lets nothing go directly, to try out the relay. */
	onlyRelay = false,
): GetConnectionSettings => {
	const getIceServers = createIceServers({
		stun: stunServers,
		relay: meteredRelay,
		giveUpAfter: RELAY_GIVE_UP_AFTER,
		clock,
	});
	return async () => ({
		iceServers: await getIceServers(),
		iceTransportPolicy: onlyRelay ? "relay" : "all",
	});
};

/**
 * This browser's place on the PeerJS server. If it loses the server, the same
 * peer goes back to it, so that its connections stay open.
 */
const createPeer = (
	getSettings: GetConnectionSettings,
	/** Adds what one side listens to. */
	listen: (peer: Peer) => void,
	own?: { id: string; token: string },
) => {
	let peer: Peer | null = null;
	/** Whether the server ever knew this peer. Only then can it go back. */
	let isKnown = false;
	/** Null before it is opened, and once it is closed. */
	let handlers: SignallingHandlers | null = null;

	const connect = (config: RTCConfiguration) => {
		if (!handlers) return;
		peer?.destroy();
		const options = { ...signallingServer, debug: 0, config };
		const opened = own
			? new Peer(own.id, { ...options, token: own.token })
			: new Peer(options);
		peer = opened;
		isKnown = false;
		opened.on("open", () => {
			isKnown = true;
			handlers?.open();
		});
		// This also follows every error that costs the peer its server.
		opened.on("disconnected", () => {
			if (peer === opened) handlers?.lost();
		});
		listen(opened);
	};

	// Without a network, it can take the browser long to notice that the server
	// is gone.
	const onOffline = () => {
		if (peer?.open) peer.disconnect();
	};
	window.addEventListener("offline", onOffline);

	return {
		/** The peer, while the server is there. */
		get current() {
			return peer?.open ? peer : null;
		},
		open: (next: SignallingHandlers) => {
			handlers = next;
			if (peer && isKnown && !peer.destroyed) peer.reconnect();
			else void getSettings().then(connect);
		},
		close: () => {
			handlers = null;
			window.removeEventListener("offline", onOffline);
			peer?.destroy();
		},
	};
};

/** All connections of one side, to close them together. */
const createWiredSet = () => {
	const all = new Set<Wired>();
	return {
		add: (wired: Wired) => {
			all.add(wired);
			return wired;
		},
		close: () => {
			for (const { drop } of all) drop();
			all.clear();
		},
	};
};

export const createHostTransport = (own: {
	id: string;
	token: string;
}): HostTransport => {
	const wired = createWiredSet();
	/** Connections whose other half hasn't come yet. */
	const halves = new Map<string, Partial<Pair>>();
	let accept: ((connection: Connection) => ConnectionHandlers) | null = null;

	const take = (data: DataConnection) => {
		const { link } = (data.metadata ?? {}) as { link?: unknown };
		const channel = data.label;
		if (
			!accept ||
			typeof link !== "string" ||
			(channel !== "events" && channel !== "state")
		) {
			data.close();
			return;
		}
		const key = `${data.peer} ${link}`;
		const pair: Partial<Pair> = { ...halves.get(key), [channel]: data };
		const { events, state } = pair;
		if (!events || !state) {
			halves.set(key, pair);
			clock.setTimeout(() => {
				if (halves.delete(key)) data.close();
			}, roomTimeouts.joinGiveUpAfter);
			return;
		}
		halves.delete(key);
		// The owner gets the connection before its handlers exist.
		let mine: Wired | null = null;
		const handlers = accept({
			sendEvent: (message) => mine?.connection.sendEvent(message),
			sendState: (bytes) => mine?.connection.sendState(bytes),
			get backlog() {
				return mine?.connection.backlog ?? 0;
			},
			close: () => mine?.connection.close(),
		});
		mine = wired.add(wire({ events, state }, handlers));
	};

	const peer = createPeer(
		createConnectionSettings(),
		(opened) => opened.on("connection", take),
		own,
	);
	return {
		open: (handlers) => {
			({ accept } = handlers);
			peer.open(handlers);
		},
		close: () => {
			accept = null;
			wired.close();
			peer.close();
		},
	};
};

export const createGuestTransport = (
	roomId: string,
	onlyRelay = false,
): GuestTransport => {
	const wired = createWiredSet();
	let latest: Wired | null = null;
	const peer = createPeer(createConnectionSettings(onlyRelay), (opened) =>
		// PeerJS says this about the peer, and not about the connection.
		opened.on("error", ({ type }) => {
			if (type === "peer-unavailable") latest?.fail("host-missing");
		}),
	);
	return {
		open: peer.open,
		connect: (handlers) => {
			const { current } = peer;
			if (!current) {
				// The server went away a moment ago.
				clock.setTimeout(() => handlers.fail("unreachable"), 0);
				return {
					sendEvent: () => {},
					sendState: () => {},
					backlog: 0,
					close: () => {},
				};
			}
			// Tells the Host which two belong together.
			const metadata = { link: randomHex(4) };
			const connect = (label: Channel) =>
				current.connect(roomId, { label, metadata, ...channels[label] });
			latest = wired.add(
				wire({ events: connect("events"), state: connect("state") }, handlers),
			);
			return latest.connection;
		},
		close: () => {
			wired.close();
			peer.close();
		},
	};
};
