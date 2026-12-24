import { drawBehind, roomTimeouts } from "../config";
import { type Clock, type RoomTimeouts, createTimer } from "./clock";
import { encodeInput } from "./inputs";
import { type Playback, createPlayback } from "./playback";
import {
	type GuestMessage,
	type HostMessage,
	PROTOCOL_VERSION,
} from "./protocol";
import { type RoomProblem, type RoomSession, createRoomStore } from "./room";
import { createSignalling } from "./signalling";
import { decodeState } from "./stateCodec";
import type { Connection, GuestTransport } from "./transport";

type GuestSessionOptions = {
	transport: GuestTransport;
	clock: Clock;
	/** The player's name, or empty if they haven't typed one yet. */
	name: string;
	/** The same in every session of this browser. */
	token: string;
	/** Only tests change these. */
	timeouts?: RoomTimeouts;
	version?: number;
};

/**
 * A Guest's side of a Room. It sends what the player does, and draws what the
 * Host sends back. It decides nothing.
 */
export const createGuestSession = ({
	transport,
	clock,
	name: firstName,
	token,
	timeouts = roomTimeouts,
	version = PROTOCOL_VERSION,
}: GuestSessionOptions): RoomSession => {
	const store = createRoomStore();
	let name = firstName;
	let connection: Connection | null = null;
	/** Whether the last dial found no Host. */
	let hostMissing = false;
	let match: { number: number; playback: Playback } | null = null;
	/** The last state that came while there was no match for it. */
	let early: ArrayBuffer | null = null;
	let inputs = 0;

	const send = (message: GuestMessage) => connection?.sendEvent(message);

	const redial = createTimer(clock);
	const notFound = createTimer(clock);
	const giveUp = createTimer(clock);
	const stopTimers = () => {
		for (const timer of [redial, notFound, giveUp]) timer.stop();
	};

	const leave = () => {
		stopTimers();
		signalling.stop();
		connection = null;
		transport.close();
	};
	const close = (problem: RoomProblem) => {
		leave();
		store.set({ phase: "closed", problem });
	};

	const draw = (
		{ number, playback }: NonNullable<typeof match>,
		bytes: ArrayBuffer,
	) => {
		// It may be from the match before. Then it is of no use.
		const state = decodeState(number, bytes);
		if (state) playback.push(state, clock.now());
	};

	const hear = (message: HostMessage) => {
		switch (message.type) {
			case "refused":
				close(message.reason);
				return;
			case "room": {
				stopTimers();
				const { players, playerId, settings } = message;
				if (!message.match) {
					match = null;
					store.set({ phase: "lobby", players, playerId, settings });
					return;
				}
				const { number, bots } = message.match;
				if (match?.number !== number) {
					match = { number, playback: createPlayback(drawBehind.guest) };
					if (early) draw(match, early);
					early = null;
				}
				store.set({
					phase: "match",
					players,
					playerId,
					match: number,
					bots,
					isPaused: false,
				});
				return;
			}
			case "choose": {
				stopTimers();
				const { players, playerId, bots, open } = message;
				match = null;
				store.set({ phase: "choosing", players, playerId, bots, open });
				return;
			}
			case "events":
				if (match?.number !== message.match) return;
				match.playback.pushEvents(message.step, message.events);
				return;
		}
	};

	const dial = () => {
		const isIn = () => store.getState().phase !== "connecting";
		const mine = transport.connect({
			open: () => {
				hostMissing = false;
				if (connection === mine) send({ type: "hello", version, name, token });
			},
			event: (message) => {
				// The Host runs the match, so its messages are trusted.
				if (connection === mine) hear(message as HostMessage);
			},
			state: (bytes) => {
				if (connection !== mine) return;
				if (match) draw(match, bytes);
				// It can overtake the message that lets the Guest into the match, and
				// after the match has ended no other one follows.
				else early = bytes;
			},
			close: () => {
				if (connection !== mine) return;
				if (isIn()) close("host-lost");
				else redial.start(timeouts.redialEvery, dial);
			},
			fail: (reason) => {
				if (connection !== mine) return;
				hostMissing = reason === "host-missing";
				redial.start(timeouts.redialEvery, dial);
			},
		});
		connection = mine;
	};

	const signalling = createSignalling({
		clock,
		timeouts,
		open: transport.open,
		reached: () => {
			// Reached again: whatever was going on goes on.
			if (connection) return;
			notFound.start(timeouts.notFoundAfter, () => {
				if (hostMissing) close("not-found");
			});
			giveUp.start(timeouts.joinGiveUpAfter, () =>
				close(hostMissing ? "not-found" : "could-not-connect"),
			);
			dial();
		},
	});
	giveUp.start(timeouts.signallingGiveUpAfter, () =>
		close("could-not-connect"),
	);
	signalling.reach();

	return {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => match?.playback.look(clock.now()) ?? null,
		control: (input) => {
			if (!match) return;
			connection?.sendState(encodeInput({ number: ++inputs, input }));
			if (input.buy) send({ type: "buy", slot: input.buy });
		},
		sit: (seat) => send({ type: "sit", seat }),
		rename: (next) => {
			name = next;
			send({ type: "rename", name });
		},
		host: null,
		leave,
	};
};
