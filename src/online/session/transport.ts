// What a Room needs from the network. The app has it from PeerJS, and tests
// from an in-memory one. A transport makes one attempt at whatever it is asked.
// When to try again, and when to give up, is for the session to decide.

/** Between the Host and one Guest, over two channels. */
export type Connection = {
	/** Sends plain JSON data. It arrives, and in order. */
	sendEvent: (message: unknown) => void;
	/** Sends bytes. They may arrive late, and after newer ones. */
	sendState: (bytes: ArrayBuffer) => void;
	/** How many bytes of states are still waiting to go out. */
	readonly backlog: number;
	/**
	 * Closes it once the events sent so far are out. Its own side hears nothing
	 * more from it.
	 */
	close: () => void;
};

/** What a connection tells its owner. */
export type ConnectionHandlers = {
	/** Both channels are ready to send. */
	open: () => void;
	/** Both of these come from another browser, so check them before use. */
	event: (message: unknown) => void;
	state: (bytes: ArrayBuffer) => void;
	/** It was open, and is closed or lost. Nothing follows. */
	close: () => void;
	/**
	 * It never opened. Either no Host has the Room's id, or the two browsers
	 * can't reach each other. Nothing follows.
	 */
	fail: (reason: "host-missing" | "unreachable") => void;
};

/** What a transport says about the server that introduces the browsers. */
export type SignallingHandlers = {
	open: () => void;
	/**
	 * Not reached, or lost again. Open connections live on. Nothing follows until
	 * the transport is opened again.
	 */
	lost: () => void;
};

export type HostTransport = {
	/**
	 * Takes the Room's id, and from then on calls `accept` for every Guest who
	 * dials it. Call it again after `lost` to try again.
	 */
	open: (
		handlers: SignallingHandlers & {
			accept: (connection: Connection) => ConnectionHandlers;
		},
	) => void;
	/** Closes every connection at once and gives up the id, for good. */
	close: () => void;
};

export type GuestTransport = {
	open: (handlers: SignallingHandlers) => void;
	/** Dials the Host, once the server is reached. */
	connect: (handlers: ConnectionHandlers) => Connection;
	/** Closes every connection at once, for good. */
	close: () => void;
};
