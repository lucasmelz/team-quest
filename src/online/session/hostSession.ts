import type { Bots } from "../../sim/bots";
import { createRandom } from "../../sim/random";
import { FIRST_BOT_ORDER, placeHeroes } from "../../sim/seats";
import { type MatchMap, createSimulation } from "../../sim/simulation";
import type { HeroInput, MatchState } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import {
	BACKED_UP_BYTES,
	CLOSE_AFTER,
	PING_EVERY,
	STATES_PER_SECOND,
	drawBehind,
	roomTimeouts,
	waitingInputs,
} from "../config";
import {
	type Clock,
	type RoomTimeouts,
	type StartTicking,
	createTimer,
} from "./clock";
import { type Controls, createControls, decodeInputs } from "./inputs";
import { type Playback, createPlayback } from "./playback";
import {
	type GuestMessage,
	type HostMessage,
	PROTOCOL_VERSION,
	isSentToGuests,
	readGuestMessage,
} from "./protocol";
import {
	type Pause,
	type Player,
	type RoomProblem,
	type RoomSession,
	type Settings,
	cleanName,
	createRoomStore,
} from "./room";
import type { LastSave, SavedRoom } from "./savedRoom";
import {
	canMoveTo,
	fits,
	lineUp,
	seatForNext,
	swapFor,
	withSwap,
} from "./seating";
import { createSignalling } from "./signalling";
import { encodeState, withOwnHero } from "./stateCodec";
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
	/** The Room as this tab saved it, if it was its Host before. */
	saved?: LastSave | null;
	/** Told once a second how to go on with the Room, or that it has ended. */
	onSave?: (room: SavedRoom | "ended") => void;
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
	/** When anything at all came from them last. */
	heardAt: number;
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
	/** Null while it goes on. */
	pause: Pausing | null;
	/** Where the bots get their luck from. */
	random: () => number;
	playback: Playback;
};

type Pausing = {
	why: Pause;
	/** When the match stopped. */
	from: number;
	/** When `why` became the reason. */
	since: number;
	/** The ids of the players who are expected back. */
	missing: Set<number>;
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
	saved = null,
	onSave = () => {},
	timeouts = roomTimeouts,
	version = PROTOCOL_VERSION,
}: HostSessionOptions): RoomSession => {
	const simulation = createSimulation(map);
	const store = createRoomStore();
	/** Someone without a connection is the Host. */
	const controlsFor = (connection: Connection | null) =>
		createControls(
			clock,
			timeouts.inputStaleAfter,
			connection ? waitingInputs.guest : waitingInputs.host,
		);
	const join = (
		player: Player,
		token: string | null,
		connection: Connection | null,
	): Member => ({
		player,
		token,
		controls: controlsFor(connection),
		connection,
		heardAt: clock.now(),
		sentStep: -1,
	});
	/** What this Room goes on from, if anything. */
	const before =
		saved && saved.room !== "ended" && saved.room.version === version
			? saved.room
			: null;
	/** How much longer the Room waits for its Host. Nobody waits in an empty one. */
	const timeLeft =
		saved && before && (before.match || before.guests.length > 0)
			? timeouts.hostBackWithin - saved.age
			: null;
	/** Once it is, nothing changes any more. */
	let isOver = saved?.room === "ended" || (timeLeft !== null && timeLeft <= 0);
	/** Whether the Room has started, or goes on. */
	let isOpen = false;

	let settings: Settings = before?.settings ?? {
		teamSize: 3,
		difficulty: "medium",
		botOrder: FIRST_BOT_ORDER,
	};
	const firstSeat = seatForNext([], settings.teamSize);
	if (firstSeat === undefined) throw new Error("There is no Seat for the Host");
	let people = before?.people ?? 1;
	const me = join(
		{ id: 0, seat: firstSeat, ...before?.host, name: cleanName(name) },
		null,
		null,
	);
	let members: readonly Member[] = [me];
	/** Empty between matches. */
	let newcomers: readonly Newcomer[] = [];
	/** In the lobby, only those who haven't come back since the Host did. */
	let absent: readonly Absent[] = (before?.guests ?? []).map(
		({ player, token, goneFor }) => ({
			player,
			token,
			since: clock.now() - (goneFor ?? 0),
		}),
	);
	const removedTokens = new Set(removed);
	let match: Match | null = null;
	/** How many matches the Room has had. */
	let matches = before?.matches ?? 0;
	let inputs = 0;
	let ticks = 0;
	let stopTicking = () => {};

	/** In the lobby, the Seats of those who are expected back stay theirs. */
	const playersNow = () => [
		...members.map(({ player }) => player),
		...(match ? [] : absent.map(({ player }) => player)),
	];

	/** Whether the connection to a Guest seems to be gone. */
	const isQuiet = ({ heardAt }: Member) =>
		clock.now() - heardAt >= timeouts.quietAfter;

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
		if (isOver) return;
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
		const now = match && {
			number: match.number,
			bots: match.seats.bots,
			pause: match.pause?.why ?? null,
		};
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
		show();
	};

	/** Shows this page how the Room is now. */
	const show = () => {
		const players = playersNow();
		const playerId = me.player.id;
		store.set(
			match
				? {
						phase: "match",
						players,
						playerId,
						match: match.number,
						bots: match.seats.bots,
						pause: match.pause?.why ?? null,
						...(newcomers.length > 0 && { isSomeoneChoosing: true }),
					}
				: {
						phase: "lobby",
						players,
						playerId,
						settings,
						server: signalling.status,
					},
		);
	};

	/** Sends the state to every Guest who has room for it and hasn't had it. */
	const sendState = ({ number, state, seats }: Match) => {
		let bytes: ArrayBuffer | undefined;
		for (const member of members) {
			const { connection, sentStep, player, controls } = member;
			if (!connection || sentStep === state.step) continue;
			if (connection.backlog >= BACKED_UP_BYTES) continue;
			bytes ??= encodeState(number, state);
			const hero = state.heroes.find(({ id }) => id === player.seat);
			const isBot = seats.bots.includes(player.seat);
			const own = {
				applied: isBot ? null : controls.applied,
				effects: hero?.effects ?? [],
			};
			connection.sendState(withOwnHero(bytes, own));
			member.sentStep = state.step;
		}
	};

	/** What this tab needs to go on with the Room after a refresh. */
	const save = () => {
		const { phase } = store.getState();
		if (phase !== "lobby" && phase !== "match") return;
		const guests = [
			...members.flatMap(({ player, token }) =>
				token === null ? [] : [{ player, token, goneFor: null }],
			),
			...absent.map(({ player, token, since }) => ({
				player,
				token,
				goneFor: clock.now() - since,
			})),
		];
		onSave({
			version,
			people,
			matches,
			settings,
			host: me.player,
			guests,
			match: match && {
				state: match.state,
				isPaused: match.pause?.why === "by-choice",
			},
		});
	};

	/** Stops the match, or changes why it stands still. */
	const pause = (current: Match, why: Pause, missing: Set<number>) => {
		const now = clock.now();
		const from = current.pause?.from ?? now;
		current.pause = { why, from, since: now, missing };
		announce();
	};

	const resume = (current: Match) => {
		if (!current.pause) return;
		current.playback.skip(clock.now() - current.pause.from);
		current.pause = null;
		// They weren't away. They had no match to play.
		for (const { controls } of members) controls.wake();
		announce();
	};

	/** Stops a match that has lost its Guests, and lets it go on in time. */
	const watch = (current: Match) => {
		const guests = members.filter(({ connection }) => connection !== null);
		if (!current.pause) {
			// One Guest who is gone has a problem of their own. If all of them and the
			// server are, then so does the Host.
			const isCutOff =
				signalling.status !== "reached" &&
				guests.length > 0 &&
				guests.every(isQuiet);
			if (!isCutOff) return;
			const missing = new Set(guests.map(({ player }) => player.id));
			pause(current, "host-away", missing);
			return;
		}
		const { why, since, missing } = current.pause;
		const waited = clock.now() - since;
		if (why === "host-away") {
			const isBack =
				signalling.status === "reached" ||
				guests.some((each) => !isQuiet(each));
			if (isBack) pause(current, "players-away", missing);
			else if (waited >= timeouts.hostBackWithin) end();
		} else if (why === "players-away") {
			if (missing.size === 0 || waited >= timeouts.playersBackWithin) {
				resume(current);
			}
		}
	};

	const step = (current: Match) => {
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
				: members.find(({ player }) => player.seat === id)?.controls.take();
		}
		const { state, events } = simulation.step(current.state, heroInputs);
		current.state = state;
		current.playback.push(state, clock.now());
		current.playback.pushEvents(state.step, events);

		const forGuests = events.filter(isSentToGuests);
		if (forGuests.length === 0) return;
		const message: HostMessage = {
			type: "events",
			match: current.number,
			step: state.step,
			events: forGuests,
		};
		for (const { connection } of members) connection?.sendEvent(message);
	};

	const everySecond = () => {
		const ping: HostMessage = { type: "ping" };
		for (const { connection } of [...members, ...newcomers]) {
			connection?.sendEvent(ping);
		}
		if (!match) {
			const expected = absent.filter(
				({ since }) => clock.now() - since < timeouts.hostBackWithin,
			);
			if (expected.length < absent.length) {
				absent = expected;
				announce();
			}
		}
		save();
	};

	/** Goes on for as long as the Room does, also in the lobby. */
	const tick = () => {
		ticks++;
		if (ticks % ((PING_EVERY * STEPS_PER_SECOND) / 1000) === 0) everySecond();
		if (!match) return;
		if (!match.state.result) {
			watch(match);
			if (isOver) return;
			if (!match.pause) step(match);
		}
		const sentBy = (count: number) =>
			Math.floor((count * STATES_PER_SECOND) / STEPS_PER_SECOND);
		// This goes on after the end, which everyone has to see, even with a slow
		// connection.
		if (sentBy(ticks) > sentBy(ticks - 1)) sendState(match);
	};

	/** Shows a match from a state on, whether it is new or goes on. */
	const play = (state: MatchState, seed: number): Match => {
		const playback = createPlayback(drawBehind.host);
		playback.push(state, clock.now());
		return {
			number: matches,
			state,
			seats: seatsOf(state),
			pause: null,
			random: createRandom(seed),
			playback,
		};
	};

	const start = () => {
		if (store.getState().phase !== "lobby") return;
		const heroes = placeHeroes(map, lineUp(playersNow(), settings));
		const seed = createSeed();
		for (const member of members) {
			member.sentStep = -1;
			// Nothing is left of the match before, or of the time in the lobby.
			member.controls = controlsFor(member.connection);
		}
		matches++;
		match = play(simulation.start({ seed, heroes }), seed);
		announce();
	};

	const endMatch = () => {
		if (!match) return;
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
		if (!isPaused) {
			if (match.pause?.why === "by-choice") resume(match);
		} else if (!match.pause && members.length + newcomers.length === 1) {
			pause(match, "by-choice", new Set());
		}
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
		current.pause?.missing.delete(player.id);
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

	/** Who a returning Guest was, with a Seat that is theirs again. */
	const reclaim = (token: string): Player | undefined => {
		const gone = absent.filter((each) => each.token === token).at(-1);
		if (gone) {
			absent = absent.filter((other) => other !== gone);
			return gone.player;
		}
		// The connection of a tab that crashed can seem open for a while. A tab
		// that still plays keeps its Hero, though.
		const isGone = (member: Member) =>
			match
				? member.controls.silentFor() >= timeouts.inputStaleAfter
				: isQuiet(member);
		const silent = members.find(
			(member) => member.token === token && isGone(member),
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
		const gone = match
			? undefined
			: absent.find(({ player }) => player.id === playerId);
		if (gone) {
			removedTokens.add(gone.token);
			onRemoved(gone.token);
			absent = absent.filter((other) => other !== gone);
			announce();
			return;
		}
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
		if (hello.version !== version) refuse(connection, "version");
		else if (isOver) refuse(connection, "ended");
		else if (removedTokens.has(hello.token)) refuse(connection, "removed");
		else if (match) letIntoMatch(match, connection, hello);
		else {
			const { token } = hello;
			const name = cleanName(hello.name);
			const own = token === "" ? undefined : reclaim(token);
			const seat = own?.seat ?? seatForNext(playersNow(), settings.teamSize);
			if (seat === undefined) {
				refuse(connection, "full");
				return;
			}
			const player = { id: own?.id ?? people++, name, seat };
			members = [...members, join(player, token, connection)];
			announce();
		}
	};

	const hear = (member: Member) => {
		member.heardAt = clock.now();
		match?.pause?.missing.delete(member.player.id);
	};

	const accept = (connection: Connection) => {
		const find = () => members.find((each) => each.connection === connection);
		const findNewcomer = () =>
			newcomers.find((each) => each.connection === connection);
		const gone = () => {
			newcomers = newcomers.filter((each) => each.connection !== connection);
			const member = find();
			if (!member) {
				// Only this page knows of someone who was still choosing.
				if (!isOver) show();
				return;
			}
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
				if (member) hear(member);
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
				} else if (match?.pause) {
					// What is pressed during a pause isn't for the match.
				} else if (member && match && message?.type === "buy") {
					member.controls.buy(message.slot);
				}
			},
			state: (bytes: ArrayBuffer) => {
				const inputs = decodeInputs(bytes);
				const member = find();
				if (!inputs || !member) return;
				hear(member);
				if (!match?.pause) member.controls.hear(inputs);
			},
			close: gone,
			fail: gone,
		};
	};

	const closeWith = (problem: RoomProblem) =>
		store.set({ phase: "closed", problem });

	const stop = () => {
		isOver = true;
		stopTicking();
		giveUp.stop();
		signalling.stop();
	};

	/** Ends the Room because the Host was gone for too long. */
	const end = () => {
		stop();
		onSave("ended");
		transport.close();
		closeWith("over");
	};

	const leave = () => {
		if (isOver) return;
		stop();
		onSave("ended");
		for (const { connection } of [...members, ...newcomers]) {
			if (connection) refuse(connection, "ended");
		}
		// Whoever comes in meanwhile hears the same.
		clock.setTimeout(transport.close, CLOSE_AFTER);
	};

	const suspend = () => {
		if (isOver) return;
		save();
		stop();
		transport.close();
	};

	/** Goes on with the match that was saved, once its players are back. */
	const restore = ({ state, isPaused }: NonNullable<SavedRoom["match"]>) => {
		const now = clock.now();
		match = play(state, createSeed());
		if (state.result) return;
		const wereThere = (before?.guests ?? []).filter(
			({ goneFor }) => goneFor === null,
		);
		match.pause = {
			why: isPaused ? "by-choice" : "players-away",
			from: now,
			since: now,
			// The Host's own game has to load first, too.
			missing: new Set([me, ...wereThere].map(({ player }) => player.id)),
		};
	};

	const giveUp = createTimer(clock);
	const signalling = createSignalling({
		clock,
		timeouts,
		open: (handlers) => transport.open({ ...handlers, accept }),
		changed: (server) => {
			if (isOpen) {
				// Nobody else has to know, and a match doesn't show it.
				if (!match) show();
			} else if (server === "reached") {
				open();
			} else {
				const waitingFor = server === "unreachable" ? "server" : null;
				store.set({ phase: "connecting", waitingFor });
			}
		},
	});
	/** Starts the Room, or goes on with it. */
	const open = () => {
		isOpen = true;
		giveUp.stop();
		if (before?.match) restore(before.match);
		stopTicking = startTicking(tick);
		announce();
	};
	if (isOver) {
		closeWith("over");
	} else {
		const hadGuests = before !== null && before.guests.length > 0;
		// Only they need the server. The Host can always play with bots.
		if (hadGuests && timeLeft !== null) giveUp.start(timeLeft, end);
		else open();
		signalling.start();
	}

	return {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => match?.playback.look(match.pause?.from ?? clock.now()) ?? null,
		control: (input) => {
			if (match?.pause) {
				// What is pressed during a pause isn't for the match.
				match.pause.missing.delete(me.player.id);
				return;
			}
			me.controls.hear([{ number: ++inputs, input }]);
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
		suspend,
	};
};
