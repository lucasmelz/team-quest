import { placeTeams } from "../../sim/botMatch";
import { type MatchMap, createSimulation } from "../../sim/simulation";
import type { HeroInput, MatchState } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import {
	BACKED_UP_BYTES,
	STATES_PER_SECOND,
	drawBehind,
	roomTimeouts,
} from "../config";
import {
	type Clock,
	type RoomTimeouts,
	type StartTicking,
	createTimer,
} from "./clock";
import { type Controls, createControls, decodeInput } from "./inputs";
import { type Playback, createPlayback } from "./playback";
import {
	type HostMessage,
	PROTOCOL_VERSION,
	isSentToGuests,
	readGuestMessage,
} from "./protocol";
import {
	PLACES,
	type Player,
	type RoomSession,
	createRoomStore,
} from "./room";
import { createSignalling } from "./signalling";
import { encodeState } from "./stateCodec";
import type { Connection, HostTransport } from "./transport";

type HostSessionOptions = {
	transport: HostTransport;
	clock: Clock;
	startTicking: StartTicking;
	map: MatchMap;
	/** For the random generator of each match. */
	createSeed: () => number;
	/** Only tests change these. */
	timeouts?: RoomTimeouts;
	version?: number;
};

/** Someone in the Room. The Host has no connection. */
type Member = {
	player: Player;
	controls: Controls;
	connection: Connection | null;
	/** The last step whose state went out to them. */
	sentStep: number;
};

type Match = {
	number: number;
	state: MatchState;
	playback: Playback;
	/** How many steps' time has passed. It goes on after the match has ended. */
	ticks: number;
	stopTicking: () => void;
};

/**
 * The Host's side of a Room. It lets up to five Guests in, runs the match with
 * everyone's inputs, and sends them the state.
 */
export const createHostSession = ({
	transport,
	clock,
	startTicking,
	map,
	createSeed,
	timeouts = roomTimeouts,
	version = PROTOCOL_VERSION,
}: HostSessionOptions): RoomSession => {
	const simulation = createSimulation(map);
	const store = createRoomStore();
	const join = (player: Player, connection: Connection | null): Member => ({
		player,
		controls: createControls(clock, timeouts.inputStaleAfter),
		connection,
		sentStep: -1,
	});
	const [firstPlace] = PLACES;
	if (!firstPlace) throw new Error("A Room needs a place for its Host");
	const me = join(firstPlace, null);
	let members: readonly Member[] = [me];
	let match: Match | null = null;
	/** How many matches the Room has had. */
	let matches = 0;
	let inputs = 0;

	/** Tells everyone, this page included, how the Room is now. */
	const announce = () => {
		const players = members
			.map(({ player }) => player)
			.sort((a, b) => a.id - b.id);
		const number = match?.number ?? null;
		for (const { player, connection } of members) {
			const message: HostMessage = {
				type: "room",
				playerId: player.id,
				players,
				match: number,
			};
			connection?.sendEvent(message);
		}
		const playerId = me.player.id;
		store.set(
			number === null
				? { phase: "lobby", players, playerId }
				: { phase: "match", players, playerId, match: number },
		);
	};

	/** Sends the state to every Guest who has room for it and hasn't had it. */
	const sendState = ({ number, state }: Match) => {
		let bytes: ArrayBuffer | undefined;
		for (const member of members) {
			const { connection, sentStep } = member;
			if (!connection || sentStep === state.step) continue;
			if (connection.backlog >= BACKED_UP_BYTES) continue;
			bytes ??= encodeState(number, state);
			connection.sendState(bytes);
			member.sentStep = state.step;
		}
	};

	const tick = (current: Match) => {
		if (!current.state.result) {
			const heroInputs: Record<number, HeroInput | undefined> = {};
			for (const { player, controls } of members) {
				heroInputs[player.id] = controls.take();
			}
			const { state, events } = simulation.step(current.state, heroInputs);
			current.state = state;
			current.playback.push(state, clock.now());
			current.playback.pushEvents(state.step, events);

			const forGuests = events.filter(isSentToGuests);
			if (forGuests.length > 0) {
				const message: HostMessage = {
					type: "events",
					match: current.number,
					step: state.step,
					events: forGuests,
				};
				for (const { connection } of members) connection?.sendEvent(message);
			}
		}

		current.ticks++;
		const sentBy = (ticks: number) =>
			Math.floor((ticks * STATES_PER_SECOND) / STEPS_PER_SECOND);
		if (sentBy(current.ticks) > sentBy(current.ticks - 1)) sendState(current);

		// Everyone has to see the end, even with a slow connection.
		const isDone = members.every(
			({ connection, sentStep }) =>
				!connection || sentStep === current.state.step,
		);
		if (current.state.result && isDone) current.stopTicking();
	};

	const start = () => {
		if (store.getState().phase !== "lobby") return;
		const spots = placeTeams(map);
		const heroes = members.map(({ player }) => {
			const spot = spots.find(
				({ team, heroClass }) =>
					team === player.team && heroClass === player.heroClass,
			);
			if (!spot) throw new Error("The map has no place for a Hero");
			return { ...spot, id: player.id };
		});
		for (const member of members) member.sentStep = -1;
		const started: Match = {
			number: ++matches,
			state: simulation.start({ seed: createSeed(), heroes }),
			playback: createPlayback(drawBehind.host),
			ticks: 0,
			stopTicking: startTicking(() => tick(started)),
		};
		started.playback.push(started.state, clock.now());
		match = started;
		announce();
	};

	const endMatch = () => {
		if (!match) return;
		match.stopTicking();
		match = null;
		announce();
	};

	const refusal = (theirs: number) => {
		if (theirs !== version) return "version";
		if (match) return "started";
		return members.length >= PLACES.length ? "full" : null;
	};

	const accept = (connection: Connection) => {
		let member: Member | null = null;
		const gone = () => {
			if (!member) return;
			members = members.filter((other) => other !== member);
			member = null;
			announce();
		};
		return {
			// The Guest speaks first.
			open: () => {},
			event: (data: unknown) => {
				const message = readGuestMessage(data);
				if (!message || member) return;
				const reason = refusal(message.version);
				const place = PLACES.find(({ id }) =>
					members.every(({ player }) => player.id !== id),
				);
				if (reason || !place) {
					const refused: HostMessage = {
						type: "refused",
						reason: reason ?? "full",
					};
					connection.sendEvent(refused);
					connection.close();
					return;
				}
				member = join(place, connection);
				members = [...members, member];
				announce();
			},
			state: (bytes: ArrayBuffer) => {
				const input = decodeInput(bytes);
				if (input) member?.controls.hear(input);
			},
			close: gone,
			fail: gone,
		};
	};

	const leave = () => {
		match?.stopTicking();
		giveUp.stop();
		signalling.stop();
		transport.close();
	};

	const giveUp = createTimer(clock);
	const signalling = createSignalling({
		clock,
		timeouts,
		open: (handlers) => transport.open({ ...handlers, accept }),
		reached: () => {
			giveUp.stop();
			if (store.getState().phase === "connecting") announce();
		},
	});
	giveUp.start(timeouts.signallingGiveUpAfter, () => {
		leave();
		store.set({ phase: "closed", problem: "could-not-connect" });
	});
	signalling.reach();

	return {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => match?.playback.look(clock.now()) ?? null,
		control: (input) => me.controls.hear({ number: ++inputs, input }),
		host: { start, endMatch },
		leave,
	};
};
