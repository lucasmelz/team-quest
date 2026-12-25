import type { RoomTimeouts } from "./session/clock";

// Everything about how a Room reaches the network, in one place: the servers,
// the two channels, the rates and every timeout.

/**
 * The public PeerJS server. It only introduces two browsers to each other, and
 * the match then runs straight between them.
 */
export const signallingServer = {
	host: "0.peerjs.com",
	port: 443,
	path: "/",
	secure: true,
} as const;

/** Each browser learns its own public address from one of these. */
export const stunServers = [
	{ urls: "stun:stun.l.google.com:19302" },
	{ urls: "stun:stun.cloudflare.com:3478" },
];

/** How long Metered may take to answer before a Room does without it, in ms. */
export const RELAY_GIVE_UP_AFTER = 5_000;

/**
 * Every Guest has both of these with the Host. PeerJS sends a lost message
 * again on either: `reliable: false` only stops the later ones from waiting.
 */
export const channels = {
	/** Who is in the Room, starts, and effects to show: in order, as JSON. */
	events: { reliable: true, serialization: "json" },
	/** The state from the Host and the inputs from a Guest: in any order, binary. */
	state: { reliable: false, serialization: "raw" },
} as const;

/** How often the Host sends the state. It takes 30 steps a second. */
export const STATES_PER_SECOND = 20;

/**
 * The most bytes that a state may take. More would split it into two packets,
 * and go over 1 Mbps of upload with five Guests.
 */
export const STATE_BYTES = 1100;

/** With this many bytes still waiting to go out, a Guest is skipped. */
export const BACKED_UP_BYTES = 2 * STATE_BYTES;

/** How far behind the newest state the match is drawn, in ms. */
export const drawBehind = {
	/** Enough for the next state to be there, even if it comes a little late. */
	guest: 100,
	/** The Host has its states at once. This only evens out its timer. */
	host: 40,
};

/**
 * How many of a Guest's inputs go into each message, the newest one included.
 * So one that comes late or after a newer one holds nothing up.
 */
export const INPUTS_PER_MESSAGE = 8;

/** The most inputs that may wait for a step of the match. */
export const waitingInputs = {
	/**
	 * Each of a Guest's inputs should count for one step, as it did for them. More
	 * than this many, such as after a gap, would only make them play in the past.
	 */
	guest: 6,
	/** The Host has nothing to wait for. */
	host: 1,
};

/**
 * A Guest's own Hero moves at once, and is corrected when the Host's answer says
 * something else. Both times are in ms.
 */
export const prediction = {
	/** How long it may go on without an answer. */
	longest: 1500,
	/** How soon about two thirds of a correction are done. */
	smoothing: 150,
	/** From this many pixels on, such as after a respawn, it is done at once. */
	snapFrom: 200,
};

/** Every timeout of a Room, in ms. */
export const roomTimeouts: RoomTimeouts = {
	/** How long the PeerJS server or the Host may take before the page says so. */
	stillTryingAfter: 10_000,
	/** How long the PeerJS server may take before a Guest gives up. */
	signallingGiveUpAfter: 60_000,
	/** How soon the PeerJS server is tried again after it fails. */
	signallingRetryEvery: 2_000,
	/** How soon a Guest dials the Host again after it failed. */
	redialEvery: 2_000,
	/** How long a Guest dials a Host who isn't there. */
	notFoundAfter: 15_000,
	/** How long a Guest has to get into a Room whose Host is there. */
	joinGiveUpAfter: 20_000,
	/** A player who sends no input for this long, such as from a hidden tab, stands still. */
	inputStaleAfter: 500,
	/** A bot takes over for a player who sends no input for this long. */
	silentAfter: 3_000,
	/** A bot covers for a player who presses nothing for this long. */
	idleAfter: 30_000,
	/** How long a Hero is kept for a Guest who is gone, before others can take it. */
	holdHeroFor: 60_000,
	/** Someone who sends nothing at all for this long counts as cut off. */
	quietAfter: 3_000,
	/** How long a Room waits for a Host who is gone, before it ends. */
	hostBackWithin: 30_000,
	/** How long a match waits for its players once the Host is back. */
	playersBackWithin: 5_000,
	/** How long one try to reach a Host who was there before may take. */
	redialGiveUpAfter: 8_000,
};

/** How often each side of a connection lets the other know it is there, in ms. */
export const PING_EVERY = 1_000;

/**
 * How long a connection may be interrupted before it counts as lost. It often
 * comes back by itself within a few seconds.
 */
export const LOST_AFTER = 8_000;

/** How long a closed connection stays, so that its last message goes out. */
export const CLOSE_AFTER = 1_000;
