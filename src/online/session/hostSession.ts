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

/** Someone with a Seat. The Host has no connection. */
type Member = {
	player: Player;
	/** Which browser it is. The Host needs none. */
	token: string | null;
	controls: Controls;
	connection: Connection | null;
	/** The last step whose state went out to them. */
	sentStep: number;
};

/** Someone who came in during a match, and has to choose a Hero. */
type Newcomer = {
	id: number;
	name: string;
	token: string;
	connection: Connection;
};

/** A Guest who is gone, and gets their Hero back if they return. */
type Absent = { player: Player; token: string; since: number };

type Match = {
	number: number;
	state: MatchState;
	/** Who plays the Heroes, as everyone was told last. */
	seats: MatchSeats;
	/** When it was paused, or null while it goes on. */
	pausedAt: number | null;
	/** Where the bots get their luck from. */
	random: () => number;
	playback: Playback;
	/** How many steps' time has passed. It goes on after the match has ended. */
	ticks: number;
	stopTicking: () => void;
};

/** Both are ids of Seats that are in the match. */
type MatchSeats = {
	/** Whose Heroes bots play now. */
	bots: readonly number[];
	/** The ones that someone new can take. */
	open: readonly number[];
};

const isSame = (one: MatchSeats, other: MatchSeats) =>
	String(one.bots) === String(other.bots) &&
	String(one.open) === String(other.open);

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
	// Both are empty between matches.
	let newcomers: readonly Newcomer[] = [];
	let absent: readonly Absent[] = [];
	const removedTokens = new Set(removed);
	let match: Match | null = null;
	/** How many matches the Room has had. */
	let matches = 0;
	let inputs = 0;

	const playersNow = () => members.map(({ player }) => player);

	/** Whether a bot plays for them until they are back. */
	const isAway = ({ controls }: Member) =>
		controls.silentFor() >= timeouts.silentAfter ||
		controls.idleFor() >= timeouts.idleAfter;

	/** Whether someone else can have their Hero, although they are connected. */
	const hasLostHero = ({ connection, controls }: Member) =>
		connection !== null &&
		controls.silentFor() >= timeouts.silentAfter + timeouts.holdHeroFor;

	const seatsOf = ({ heroes }: MatchState): MatchSeats => {
		const inMatch = heroes.map(({ id }) => id);
		const memberIn = (seat: number) =>
			members.find(({ player }) => player.seat === seat);
		return {
			bots: inMatch.filter((seat) => {
				const member = memberIn(seat);
				return !member || isAway(member);
			}),
			open: inMatch.filter((seat) => {
				const member = memberIn(seat);
				if (member) return hasLostHero(member);
				return absent.every(
					({ player, since }) =>
						player.seat !== seat ||
						clock.now() - since >= timeouts.holdHeroFor,
				);
			}),
		};
	};

	/** Tells everyone, this page included, how the Room is now. */
	const announce = () => {
		const players = playersNow();
		if (match) {
			match.seats = seatsOf(match.state);
			const { bots, open } = match.seats;
			if (open.length === 0) {
				for (const { connection } of newcomers) refuse(connection, "full");
				newcomers = [];
			}
			for (const { id: playerId, connection } of newcomers) {
				const message: HostMessage = {
					type: "choose",
					playerId,
					players,
					bots,
					open,
				};
				connection.sendEvent(message);
			}
		}
		const now = match && { number: match.number, bots: match.seats.bots };
		for (const { player, connection } of members) {
			const message: HostMessage = {
				type: "room",
				playerId: player.id,
				players,
				settings,
				match: now,
			};
			connection?.sendEvent(message);
		}
		const playerId = me.player.id;
		store.set(
			match
				? {
						phase: "match",
						players,
						playerId,
						match: match.number,
						bots: match.seats.bots,
						isPaused: match.pausedAt !== null,
					}
				: { phase: "lobby", players, playerId, settings },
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
		if (current.pausedAt !== null) return;
		if (!current.state.result) {
			// Someone may have come back, or been away for long enough.
			if (!isSame(seatsOf(current.state), current.seats)) announce();
			const heroInputs: Record<number, HeroInput | undefined> = {};
			for (const { id } of current.state.heroes) {
				heroInputs[id] = current.seats.bots.includes(id)
					? bots.chooseInput(
							current.state,
							id,
							settings.difficulty,
							current.random,
						)
					: members
							.find(({ player }) => player.seat === id)
							?.controls.take();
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
		for (const member of members) {
			member.sentStep = -1;
			// Nothing is left of the match before, or of the time in the lobby.
			member.controls = createControls(clock, timeouts.inputStaleAfter);
		}
		const state = simulation.start({ seed, heroes });
		const started: Match = {
			number: ++matches,
			state,
			seats: seatsOf(state),
			pausedAt: null,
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
		absent = [];
		const unseated = newcomers;
		newcomers = [];
		for (const { id, name, token, connection } of unseated) {
			const seat = seatForNext(playersNow(), settings.teamSize);
			if (seat === undefined) refuse(connection, "full");
			else members = [...members, join({ id, name, seat }, token, connection)];
		}
		announce();
	};

	const setPaused = (isPaused: boolean) => {
		if (!match || match.state.result) return;
		if ((match.pausedAt !== null) === isPaused) return;
		if (isPaused && members.length + newcomers.length > 1) return;
		if (match.pausedAt === null) {
			match.pausedAt = clock.now();
		} else {
			match.playback.skip(clock.now() - match.pausedAt);
			match.pausedAt = null;
			// They weren't away. They had no match to play.
			me.controls.wake();
		}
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

	/** Gives someone a Hero of the match that is on. */
	const enter = (
		current: Match,
		player: Player,
		token: string,
		connection: Connection,
	) => {
		members = [...members, join(player, token, connection)];
		setPaused(false);
		announce();
		// After the end of the match, nothing else would send it.
		sendState(current);
	};

	/** Lets a newcomer take over the Hero of a bot. */
	const takeOver = (newcomer: Newcomer, seat: number) => {
		// Someone else may have been faster.
		if (!match || !seatsOf(match.state).open.includes(seat)) return;
		const { id, name, token, connection } = newcomer;
		newcomers = newcomers.filter((other) => other !== newcomer);
		absent = absent.filter(({ player }) => player.seat !== seat);
		const before = members.find(({ player }) => player.seat === seat);
		if (before?.connection && before.token !== null) {
			members = members.filter((other) => other !== before);
			newcomers = [
				...newcomers,
				{
					id: before.player.id,
					name: before.player.name,
					token: before.token,
					connection: before.connection,
				},
			];
		}
		enter(match, { id, name, seat }, token, connection);
	};

	/** The Hero that a returning Guest had, which is theirs again. */
	const reclaim = (token: string): Player | undefined => {
		const gone = absent.filter((each) => each.token === token).at(-1);
		if (gone) {
			absent = absent.filter((other) => other !== gone);
			return gone.player;
		}
		// The connection of a tab that crashed can seem open for a while. A tab
		// that still plays keeps its Hero, though.
		const silent = members.find(
			(member) =>
				member.token === token &&
				member.controls.silentFor() >= timeouts.inputStaleAfter,
		);
		if (!silent?.connection) return undefined;
		members = members.filter((other) => other !== silent);
		refuse(silent.connection, "elsewhere");
		return silent.player;
	};

	const letIntoMatch = (
		current: Match,
		connection: Connection,
		{ token, ...hello }: GuestMessage & { type: "hello" },
	) => {
		const name = cleanName(hello.name);
		const own = token === "" ? undefined : reclaim(token);
		if (own) {
			enter(current, { ...own, name }, token, connection);
		} else if (seatsOf(current.state).open.length === 0) {
			refuse(connection, "full");
		} else {
			newcomers = [...newcomers, { id: people++, name, token, connection }];
			setPaused(false);
			announce();
		}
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
		else if (match) letIntoMatch(match, connection, hello);
		else if (seat === undefined) refuse(connection, "full");
		else {
			const player = { id: people++, name: cleanName(hello.name), seat };
			members = [...members, join(player, hello.token, connection)];
			announce();
		}
	};

	const accept = (connection: Connection) => {
		const find = () => members.find((each) => each.connection === connection);
		const findNewcomer = () =>
			newcomers.find((each) => each.connection === connection);
		const gone = () => {
			newcomers = newcomers.filter((each) => each.connection !== connection);
			const member = find();
			if (!member) return;
			const { player, token } = member;
			members = members.filter((other) => other !== member);
			if (match && token !== null) {
				absent = [...absent, { player, token, since: clock.now() }];
			}
			announce();
		};
		return {
			// The Guest speaks first.
			open: () => {},
			event: (data: unknown) => {
				const message = readGuestMessage(data);
				const member = find();
				const newcomer = findNewcomer();
				if (message?.type === "hello") {
					if (!member && !newcomer) letIn(connection, message);
				} else if (newcomer && message?.type === "sit") {
					takeOver(newcomer, message.seat);
				} else if (newcomer && message?.type === "rename") {
					newcomer.name = cleanName(message.name);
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
		look: () => match?.playback.look(match.pausedAt ?? clock.now()) ?? null,
		control: (input) => {
			// What is pressed during a pause isn't for the match.
			if (match && match.pausedAt !== null) return;
			me.controls.hear({ number: ++inputs, input });
		},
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
			setPaused,
		},
		leave,
	};
};
