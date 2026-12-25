import { type MatchMap, createSimulation } from "../../sim/simulation";
import {
	INPUTS_PER_MESSAGE,
	PING_EVERY,
	drawBehind,
	roomTimeouts,
} from "../config";
import { type Clock, type RoomTimeouts, createTimer } from "./clock";
import { type NumberedInput, encodeInputs } from "./inputs";
import { type Playback, createPlayback } from "./playback";
import { type Prediction, createPrediction } from "./prediction";
import {
	type GuestMessage,
	type HostMessage,
	PROTOCOL_VERSION,
} from "./protocol";
import {
	type RoomProblem,
	type RoomSession,
	type RoomState,
	createRoomStore,
} from "./room";
import { createSignalling } from "./signalling";
import { decodeForGuest } from "./stateCodec";
import type { Connection, GuestTransport } from "./transport";

type GuestSessionOptions = {
	transport: GuestTransport;
	clock: Clock;
	map: MatchMap;
	/** The player's name, or empty if they haven't typed one yet. */
	name: string;
	/** The same in every session of this browser. */
	token: string;
	/** Only tests change these. */
	timeouts?: RoomTimeouts;
	version?: number;
};

/** The match that the Guest is in. */
type GuestMatch = {
	number: number;
	/** Everyone, a little behind the Host. */
	playback: Playback;
	/** The Guest's own Hero, ahead of the Host. */
	prediction: Prediction;
	/** The last few inputs, from the oldest to the newest. */
	inputs: readonly NumberedInput[];
};

/**
 * A Guest's side of a Room. It sends what the player does, and draws what the
 * Host sends back. Only the player's own Hero doesn't wait for that. It decides
 * nothing.
 */
export const createGuestSession = ({
	transport,
	clock,
	map,
	name: firstName,
	token,
	timeouts = roomTimeouts,
	version = PROTOCOL_VERSION,
}: GuestSessionOptions): RoomSession => {
	const store = createRoomStore();
	const simulation = createSimulation(map);
	let name = firstName;
	/** The one in use. It stays while a lost Host is dialled over a new one. */
	let connection: Connection | null = null;
	/** The one that is being tried. */
	let attempt: Connection | null = null;
	/** Whether the last dial found no Host. */
	let hostMissing = false;
	/** How the Host said that the Room is, or null before they let the Guest in. */
	let known: RoomState | null = null;
	/** Whether the Guest was in, and hears nothing from the Host any more. */
	let isCutOff = false;
	let match: GuestMatch | null = null;
	/** Whether the Host has said on this connection which match is on. */
	let isUpToDate = false;
	/** The last state that came before that. */
	let early: ArrayBuffer | null = null;
	let inputs = 0;

	const send = (message: GuestMessage) => connection?.sendEvent(message);

	const redial = createTimer(clock);
	const notFound = createTimer(clock);
	const giveUp = createTimer(clock);
	const slowHost = createTimer(clock);
	const attemptEnds = createTimer(clock);
	/** Stops looking for the Host. */
	const stopDialling = () => {
		for (const timer of [redial, notFound, giveUp, slowHost, attemptEnds]) {
			timer.stop();
		}
		const unused = attempt;
		attempt = null;
		unused?.close();
	};
	const quiet = createTimer(clock);
	const ping = createTimer(clock);

	const leave = () => {
		stopDialling();
		quiet.stop();
		ping.stop();
		signalling.stop();
		connection = null;
		transport.close();
	};
	const close = (problem: RoomProblem) => {
		leave();
		store.set({ phase: "closed", problem });
	};

	const draw = (
		{ number, playback, prediction }: GuestMatch,
		bytes: ArrayBuffer,
	) => {
		// It may be from the match before. Then it is of no use.
		const decoded = decodeForGuest(number, bytes);
		if (!decoded) return;
		playback.push(decoded.state, clock.now());
		prediction.push(decoded.state, decoded.own, clock.now());
	};

	const show = () => {
		if (!known) return;
		if (!isCutOff) store.set(known);
		else if (known.phase !== "match") store.set({ phase: "reconnecting" });
		// The game stays open.
		else store.set({ ...known, pause: "host-away" });
	};

	/** Anything that the Host sends shows that they are there. */
	const heard = () => {
		if (!known) return;
		quiet.start(timeouts.quietAfter, cutOff);
		if (!isCutOff) return;
		isCutOff = false;
		stopDialling();
		show();
	};

	/** Shows that the Host is gone, and looks for them for a while. */
	const cutOff = () => {
		quiet.stop();
		if (isCutOff) return;
		isCutOff = true;
		giveUp.start(timeouts.hostBackWithin, () => close("host-lost"));
		redial.start(timeouts.redialEvery, dial);
		show();
	};

	const hear = (message: HostMessage) => {
		switch (message.type) {
			case "refused":
				close(message.reason);
				return;
			case "room": {
				const { players, playerId, settings } = message;
				if (!message.match) {
					match = null;
					const server = signalling.status;
					known = { phase: "lobby", players, playerId, settings, server };
				} else {
					const { number, bots, pause } = message.match;
					// A Host who comes back may go on from a little earlier. A playback
					// would take that for old states.
					if (match?.number !== number || !isUpToDate) {
						const me = players.find(({ id }) => id === playerId);
						match = {
							number,
							playback: createPlayback(drawBehind.guest),
							prediction: createPrediction(simulation, me?.seat ?? -1),
							inputs: [],
						};
						if (early) draw(match, early);
					}
					known = { phase: "match", players, playerId, match: number, bots, pause };
				}
				break;
			}
			case "choose": {
				const { players, playerId, bots, open } = message;
				match = null;
				known = { phase: "choosing", players, playerId, bots, open };
				break;
			}
			case "events":
				if (match?.number !== message.match) return;
				match.playback.pushEvents(message.step, message.events);
				return;
			case "ping":
				return;
		}
		isUpToDate = message.type === "room" && message.match !== null;
		early = null;
		stopDialling();
		show();
	};

	const pingOften = () => {
		send({ type: "ping" });
		ping.start(PING_EVERY, pingOften);
	};

	const dial = () => {
		attemptEnds.stop();
		/** Lets go of this one, and tries another one soon. */
		const again = () => {
			attempt = null;
			attemptEnds.stop();
			redial.start(timeouts.redialEvery, dial);
		};
		const mine = transport.connect({
			open: () => {
				if (attempt !== mine) return;
				hostMissing = false;
				attempt = null;
				attemptEnds.stop();
				const last = connection;
				connection = mine;
				last?.close();
				isUpToDate = false;
				early = null;
				send({ type: "hello", version, name, token });
				pingOften();
			},
			event: (message) => {
				if (connection !== mine) return;
				heard();
				// The Host runs the match, so its messages are trusted.
				hear(message as HostMessage);
			},
			state: (bytes) => {
				if (connection !== mine) return;
				heard();
				if (match && isUpToDate) draw(match, bytes);
				// It can overtake the message that lets the Guest into the match, and
				// after the match has ended no other one follows.
				else early = bytes;
			},
			close: () => {
				if (connection !== mine) return;
				connection = null;
				if (!known) again();
				// The Host went away again before saying anything.
				else if (isCutOff) redial.start(timeouts.redialEvery, dial);
				else cutOff();
			},
			fail: (reason) => {
				if (attempt !== mine) return;
				hostMissing = reason === "host-missing";
				again();
			},
		});
		attempt = mine;
		if (!known) return;
		// The Host may have gone away just as they were asked. Then no answer comes.
		attemptEnds.start(timeouts.redialGiveUpAfter, () => {
			again();
			mine.close();
		});
	};

	let hasDialled = false;
	const signalling = createSignalling({
		clock,
		timeouts,
		open: transport.open,
		changed: (server) => {
			if (known?.phase === "lobby") known = { ...known, server };
			show();
			// Once the Guest has dialled, whatever was going on goes on.
			if (hasDialled) return;
			store.set({
				phase: "connecting",
				waitingFor: server === "unreachable" ? "server" : null,
			});
			if (server !== "reached") return;
			hasDialled = true;
			slowHost.start(timeouts.stillTryingAfter, () =>
				store.set({ phase: "connecting", waitingFor: "host" }),
			);
			notFound.start(timeouts.notFoundAfter, () => {
				if (hostMissing) close("not-found");
			});
			giveUp.start(timeouts.joinGiveUpAfter, () => {
				if (hostMissing) close("not-found");
				else if (signalling.status === "reached") close("could-not-connect");
				else close("no-server");
			});
			dial();
		},
	});
	giveUp.start(timeouts.signallingGiveUpAfter, () => close("no-server"));
	signalling.start();

	return {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => {
			const now = clock.now();
			const shown = match?.playback.look(now);
			return match && shown ? match.prediction.look(shown, now) : null;
		},
		control: (input, age = 0) => {
			if (!match) return;
			const numbered = { number: ++inputs, input };
			const state = store.getState();
			if (state.phase === "match" && state.pause !== null) {
				// The Host only wants to know that the player is there.
				match.inputs = [];
				match.prediction.stop();
			} else {
				match.prediction.control(numbered, clock.now(), age);
			}
			match.inputs = [...match.inputs, numbered].slice(-INPUTS_PER_MESSAGE);
			connection?.sendState(encodeInputs(match.inputs));
			if (input.buy) send({ type: "buy", slot: input.buy });
		},
		sit: (seat) => send({ type: "sit", seat }),
		rename: (next) => {
			name = next;
			send({ type: "rename", name });
		},
		host: null,
		leave,
		suspend: leave,
	};
};
