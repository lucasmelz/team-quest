import type { Bots } from "../../sim/bots";
import { createRandom } from "../../sim/random";
import { FIRST_BOT_ORDER, placeHeroes } from "../../sim/seats";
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
	type GuestMessage,
	type HostMessage,
	PROTOCOL_VERSION,
	isSentToGuests,
	readGuestMessage,
} from "./protocol";
import {
	type Player,
	type RoomSession,
	type Settings,
	cleanName,
	createRoomStore,
} from "./room";
import {
	canMoveTo,
	fits,
	lineUp,
	seatForNext,
	swapFor,
	withSwap,
} from "./seating";
import { createSignalling } from "./signalling";
import { encodeState } from "./stateCodec";
import type { Connection, HostTransport } from "./transport";

type HostSessionOptions = {
	transport: HostTransport;
	clock: Clock;
	startTicking: StartTicking;
	map: MatchMap;
	/** They play every Hero that nobody else does. */
	bots: Bots;
	/** For the random generators of each match. */
	createSeed: () => number;
	/** The Host's own name, or empty if they haven't typed one yet. */
	name: string;
	/** The tokens of Guests who were removed from this Room before. */
	removed?: readonly string[];
	/** Told the token of every Guest who is removed, to keep it. */
	onRemoved?: (token: string) => void;
	/** Only tests change these. */
	timeouts?: RoomTimeouts;
	version?: number;
};

/** Someone in the Room. The Host has no connection. */
type Member = {
	player: Player;
	/** Which browser it is. The Host needs none. */
	token: string | null;
	controls: Controls;
	connection: Connection | null;
	/** The last step whose state went out to them. */
	sentStep: number;
};

type Match = {
	number: number;
	state: MatchState;
	/** Where the bots get their luck from. */
	random: () => number;
	playback: Playback;
	/** How many steps' time has passed. It goes on after the match has ended. */
	ticks: number;
	stopTicking: () => void;
};

/**
 * The Host's side of a Room. It lets up to five Guests in, decides who sits
 * where, runs the match with everyone's inputs and bots for the other Heroes, and
 * sends the Guests its state.
 */
export const createHostSession = ({
	transport,
	clock,
	startTicking,
	map,
	bots,
	createSeed,
	name,
	removed = [],
	onRemoved = () => {},
	timeouts = roomTimeouts,
	version = PROTOCOL_VERSION,
}: HostSessionOptions): RoomSession => {
	const simulation = createSimulation(map);
	const store = createRoomStore();
	const join = (
		player: Player,
		token: string | null,
		connection: Connection | null,
	): Member => ({
		player,
		token,
		controls: createControls(clock, timeouts.inputStaleAfter),
		connection,
		sentStep: -1,
	});
	let settings: Settings = {
		teamSize: 3,
		difficulty: "medium",
		botOrder: FIRST_BOT_ORDER,
	};
	const firstSeat = seatForNext([], settings.teamSize);
	if (firstSeat === undefined) throw new Error("There is no Seat for the Host");
	let people = 0;
	const me = join(
		{ id: people++, name: cleanName(name), seat: firstSeat },
		null,
		null,
	);
	let members: readonly Member[] = [me];
	const removedTokens = new Set(removed);
	let match: Match | null = null;
	/** How many matches the Room has had. */
	let matches = 0;
	let inputs = 0;

	const playersNow = () => members.map(({ player }) => player);

	/** Tells everyone, this page included, how the Room is now. */
	const announce = () => {
		const players = playersNow();
		const number = match?.number ?? null;
		for (const { player, connection } of members) {
			const message: HostMessage = {
				type: "room",
				playerId: player.id,
				players,
				settings,
				match: number,
			};
			connection?.sendEvent(message);
		}
		const playerId = me.player.id;
		store.set(
			number === null
				? { phase: "lobby", players, playerId, settings }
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
			for (const { id } of current.state.heroes) {
				const member = members.find(({ player }) => player.seat === id);
				heroInputs[id] = member
					? member.controls.take()
					: bots.chooseInput(
							current.state,
							id,
							settings.difficulty,
							current.random,
						);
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
		const heroes = placeHeroes(map, lineUp(playersNow(), settings));
		const seed = createSeed();
		for (const member of members) member.sentStep = -1;
		const started: Match = {
			number: ++matches,
			state: simulation.start({ seed, heroes }),
			random: createRandom(seed),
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

	/** Nothing about the teams changes during a match. */
	const change = (changes: Partial<Settings>) => {
		if (match) return;
		settings = { ...settings, ...changes };
		announce();
	};

	const sit = (member: Member, seat: number) => {
		const { player } = member;
		if (match) return;
		if (!canMoveTo(playersNow(), settings.teamSize, player.id, seat)) return;
		member.player = { ...player, seat };
		announce();
	};

	const rename = (member: Member, next: string) => {
		member.player = { ...member.player, name: cleanName(next) };
		announce();
	};

	const refuse = (
		connection: Connection,
		reason: (HostMessage & { type: "refused" })["reason"],
	) => {
		const message: HostMessage = { type: "refused", reason };
		connection.sendEvent(message);
		connection.close();
	};

	const remove = (playerId: number) => {
		const member = members.find(({ player }) => player.id === playerId);
		// The Host has neither of the two.
		if (!member?.connection || member.token === null) return;
		removedTokens.add(member.token);
		onRemoved(member.token);
		members = members.filter((other) => other !== member);
		refuse(member.connection, "removed");
		announce();
	};

	const letIn = (
		connection: Connection,
		hello: GuestMessage & { type: "hello" },
	) => {
		const seat = seatForNext(playersNow(), settings.teamSize);
		if (hello.version !== version) refuse(connection, "version");
		else if (removedTokens.has(hello.token)) refuse(connection, "removed");
		else if (match) refuse(connection, "started");
		else if (seat === undefined) refuse(connection, "full");
		else {
			const player = { id: people++, name: cleanName(hello.name), seat };
			members = [...members, join(player, hello.token, connection)];
			announce();
		}
	};

	const accept = (connection: Connection) => {
		const find = () => members.find((each) => each.connection === connection);
		const gone = () => {
			const member = find();
			if (!member) return;
			members = members.filter((other) => other !== member);
			announce();
		};
		return {
			// The Guest speaks first.
			open: () => {},
			event: (data: unknown) => {
				const message = readGuestMessage(data);
				const member = find();
				if (message?.type === "hello") {
					if (!member) letIn(connection, message);
				} else if (member && message?.type === "sit") {
					sit(member, message.seat);
				} else if (member && message?.type === "rename") {
					rename(member, message.name);
				} else if (member && match && message?.type === "buy") {
					member.controls.buy(message.slot);
				}
			},
			state: (bytes: ArrayBuffer) => {
				const input = decodeInput(bytes);
				if (input) find()?.controls.hear(input);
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
		sit: (seat) => sit(me, seat),
		rename: (next) => rename(me, next),
		host: {
			setTeamSize: (teamSize) => {
				if (fits(playersNow(), teamSize)) change({ teamSize });
			},
			setDifficulty: (difficulty) => change({ difficulty }),
			swapBot: (seat) => {
				const other = swapFor(playersNow(), settings, seat);
				if (other === undefined) return;
				change({ botOrder: withSwap(settings.botOrder, seat, other) });
			},
			remove,
			start,
			endMatch,
		},
		leave,
	};
};
