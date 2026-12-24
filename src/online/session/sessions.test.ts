import { describe, expect, it } from "vitest";
import { balance } from "../../sim/balance";
import type { Bots } from "../../sim/bots";
import { SEATS, type TeamSize } from "../../sim/seats";
import type { MatchMap } from "../../sim/simulation";
import type { HeroInput, HeroState, MatchEvent } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import { BACKED_UP_BYTES, drawBehind, roomTimeouts } from "../config";
import { type FakeClock, createFakeClock } from "./fakeClock";
import { createFakeNetwork } from "./fakeNetwork";
import { createGuestSession } from "./guestSession";
import { createHostSession } from "./hostSession";
import { PROTOCOL_VERSION } from "./protocol";
import { type RoomSession, cleanName } from "./room";
import { testMap } from "./testMap";
import type { HostTransport } from "./transport";

const FRAME = 1000 / 60;

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false, q: false, e: false },
	...changes,
});
const attack = { attack: true, q: false, e: false };

/** Bots that stand still, to not get in the way of the players. */
const idleBots: Bots = { chooseInput: () => input() };

/** The ids of the Seats. */
const BLUE = { knight: 0, archer: 1, mage: 2 };
const RED = { knight: 3, archer: 4, mage: 5 };

/** A Host session, with everything that a test doesn't look at. */
const createHost = (
	clock: FakeClock,
	transport: HostTransport,
	options: Partial<Parameters<typeof createHostSession>[0]> = {},
) =>
	createHostSession({
		transport,
		clock,
		startTicking: clock.startTicking,
		map: testMap,
		bots: idleBots,
		createSeed: () => 1,
		name: "",
		...options,
	});

/** A Room on an in-memory network, with its Host already there. */
const openRoom = (options: Parameters<typeof createHost>[2] = {}) => {
	const clock = createFakeClock();
	const network = createFakeNetwork(clock);
	const host = createHost(clock, network.host(), options);
	let browsers = 0;
	/** Another browser opens the Room's link. */
	const join = (
		delay = 0,
		{
			version,
			name = "",
			token = `browser ${browsers++}`,
		}: { version?: number; name?: string; token?: string } = {},
	) => {
		const { transport, line } = network.guest(delay);
		const session = createGuestSession({
			transport,
			clock,
			version,
			name,
			token,
		});
		clock.advance(4 * delay + 1);
		return { session, line };
	};
	/** Draws and plays for some time, as every browser does for each frame. */
	const play = (
		ms: number,
		players: readonly { session: RoomSession; does?: HeroInput }[],
		onFrame = () => {},
	) => {
		for (let frame = 0; frame < ms / FRAME; frame++) {
			for (const { session, does } of players) {
				if (does && frame % 2 === 0) session.control(does);
			}
			clock.advance(FRAME);
			onFrame();
		}
	};
	clock.advance(1);
	return { clock, network, host, join, play };
};

/** The same map, with bases so wide that every Hero starts inside theirs. */
const wideBases: MatchMap = {
	...testMap,
	teams: {
		blue: {
			...testMap.teams.blue,
			base: { x: 0, y: 0, width: 430, height: 320 },
		},
		red: {
			...testMap.teams.red,
			base: { x: 430, y: 0, width: 530, height: 320 },
		},
	},
};

const problemOf = (session: RoomSession) => {
	const state = session.getState();
	return state.phase === "closed" ? state.problem : null;
};
const playersOf = (session: RoomSession) => {
	const state = session.getState();
	if (state.phase !== "lobby" && state.phase !== "match") return [];
	return state.players.map(({ seat }) => {
		const { team, heroClass } = SEATS[seat] ?? {};
		return `${team} ${heroClass}`;
	});
};
const heroOf = (session: RoomSession, id: number): HeroState => {
	const hero = session.look()?.state.heroes.find((each) => each.id === id);
	if (!hero) throw new Error(`Hero ${id} is not in the match`);
	return hero;
};
const stepOf = (session: RoomSession) => session.look()?.state.step ?? -1;

describe("joining a Room", () => {
	it("fills the teams in turn, with one of each class", () => {
		const { host, join } = openRoom();
		expect(host.getState()).toMatchObject({ phase: "lobby", playerId: 0 });

		const guests = Array.from({ length: 5 }, () => join().session);

		const everyone = [
			"blue knight",
			"red knight",
			"blue archer",
			"red archer",
			"blue mage",
			"red mage",
		];
		for (const [index, session] of [host, ...guests].entries()) {
			expect(playersOf(session)).toEqual(everyone);
			expect(session.getState()).toMatchObject({ playerId: index });
		}
	});

	it("is not possible for a seventh person", () => {
		const { host, join } = openRoom();
		for (let i = 0; i < 5; i++) join();

		expect(problemOf(join().session)).toBe("full");
		expect(playersOf(host)).toHaveLength(6);
	});

	it("gives the place of someone who left to the next one", () => {
		const { clock, host, join } = openRoom();
		const { session: first } = join();
		const { session: second } = join();

		first.leave();
		clock.advance(1);
		expect(playersOf(second)).toEqual(["blue knight", "blue archer"]);
		join();
		expect(playersOf(host)).toEqual(["blue knight", "blue archer", "red knight"]);
	});

	it("needs the same version of the game", () => {
		const { host, join } = openRoom();

		expect(problemOf(join(0, { version: 999 }).session)).toBe("version");
		expect(playersOf(host)).toEqual(["blue knight"]);
	});

	it("is only possible between matches", () => {
		const { clock, host, join } = openRoom();
		const { session } = join();
		host.host?.start();
		clock.advance(1);
		expect(problemOf(join().session)).toBe("started");

		host.host?.endMatch();
		clock.advance(1);
		expect(session.getState().phase).toBe("lobby");
		expect(join().session.getState()).toMatchObject({
			phase: "lobby",
			playerId: 2,
		});
	});

	it("says so if there is no such Room, or no way to it", () => {
		for (const [problem, isHosted, after] of [
			["not-found", false, roomTimeouts.notFoundAfter],
			["could-not-connect", true, roomTimeouts.joinGiveUpAfter],
		] as const) {
			const { clock, network, host, join } = openRoom();
			network.reachable = false;
			if (!isHosted) host.leave();
			const { session } = join();
			clock.advance(after - 10);
			expect(session.getState().phase).toBe("connecting");

			clock.advance(10);
			expect(problemOf(session)).toBe(problem);
		}
	});

	it("waits for a Host who comes back within a few seconds", () => {
		const clock = createFakeClock();
		const network = createFakeNetwork(clock);
		const guest = createGuestSession({
			transport: network.guest().transport,
			clock,
			name: "",
			token: "browser",
		});
		clock.advance(5000);
		createHost(clock, network.host());
		clock.advance(roomTimeouts.redialEvery + 1);

		expect(guest.getState()).toMatchObject({ phase: "lobby", playerId: 1 });
	});

	it("keeps trying while the server doesn't answer, but not forever", () => {
		for (const comesBack of [true, false]) {
			const clock = createFakeClock();
			const network = createFakeNetwork(clock);
			network.serverAnswers = false;
			const host = createHost(clock, network.host());
			clock.advance(roomTimeouts.signallingGiveUpAfter / 2);
			expect(host.getState().phase).toBe("connecting");

			network.serverAnswers = comesBack;
			clock.advance(roomTimeouts.signallingGiveUpAfter);
			if (comesBack) expect(host.getState().phase).toBe("lobby");
			else expect(problemOf(host)).toBe("could-not-connect");
		}
	});
});

const lobbyOf = (session: RoomSession) => {
	const state = session.getState();
	if (state.phase !== "lobby") throw new Error(`In phase ${state.phase}`);
	return state;
};
const namesOf = (session: RoomSession) =>
	lobbyOf(session).players.map(({ name }) => name);
/** The Seats of a match, as `session` sees it. */
const heroesOf = (session: RoomSession) =>
	session
		.look()
		?.state.heroes.map(({ team, heroClass }) => `${team} ${heroClass}`);

describe("the lobby", () => {
	it("lets everyone move to a free Seat, but not to a taken one", () => {
		const { clock, host, join } = openRoom();
		const { session: guest } = join();

		guest.sit(BLUE.mage);
		clock.advance(1);
		// Both are friends on the same team now.
		for (const session of [host, guest]) {
			expect(playersOf(session)).toEqual(["blue knight", "blue mage"]);
		}

		host.sit(BLUE.mage);
		guest.sit(BLUE.knight);
		guest.sit(6);
		guest.sit(NaN);
		clock.advance(1);
		expect(playersOf(guest)).toEqual(["blue knight", "blue mage"]);

		host.sit(RED.archer);
		clock.advance(1);
		expect(playersOf(guest)).toEqual(["red archer", "blue mage"]);
	});

	it("gives a Seat to only one of two people who want it at once", () => {
		const { clock, host, join } = openRoom();
		const { session: far } = join(80);
		const { session: near } = join(20);

		far.sit(RED.mage);
		near.sit(RED.mage);
		clock.advance(500);

		for (const session of [host, far, near]) {
			expect(playersOf(session)).toEqual([
				"blue knight",
				"red knight",
				"red mage",
			]);
		}
		expect(lobbyOf(near).playerId).toBe(2);
	});

	it("puts a newcomer on the team with fewer people", () => {
		const { clock, host, join } = openRoom();
		host.sit(RED.mage);
		join().session.sit(RED.archer);
		clock.advance(1);

		join();
		join();
		expect(playersOf(host)).toEqual([
			"red mage",
			"red archer",
			"blue knight",
			"blue archer",
		]);
	});

	it("keeps the teams within the size that the Host picks", () => {
		const { clock, host, join } = openRoom();
		const { session: guest } = join();
		host.host?.setTeamSize(1);
		clock.advance(1);
		expect(lobbyOf(guest).settings.teamSize).toBe(1);

		guest.sit(BLUE.mage);
		clock.advance(1);
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
		expect(problemOf(join().session)).toBe("full");

		// Any class is fine, and even the same one.
		guest.sit(RED.mage);
		host.sit(BLUE.mage);
		clock.advance(1);
		expect(playersOf(guest)).toEqual(["blue mage", "red mage"]);

		host.host?.setTeamSize(2);
		expect(problemOf(join().session)).toBeNull();
		expect(problemOf(join().session)).toBeNull();
		expect(problemOf(join().session)).toBe("full");
	});

	it("keeps a size that is large enough for the people who are there", () => {
		const { clock, host, join } = openRoom();
		join().session.sit(BLUE.archer);
		clock.advance(1);

		host.host?.setTeamSize(1);
		expect(lobbyOf(host).settings.teamSize).toBe(3);
		host.host?.setTeamSize(2);
		expect(lobbyOf(host).settings.teamSize).toBe(2);
	});

	it("shows everyone's name, also after a change", () => {
		const { clock, host, join } = openRoom({ name: "Ana" });
		const { session: guest } = join(0, { name: "  Bo  " });
		expect(namesOf(guest)).toEqual(["Ana", "Bo"]);

		guest.rename("Bea");
		host.rename("");
		clock.advance(1);
		for (const session of [host, guest]) {
			expect(namesOf(session)).toEqual(["", "Bea"]);
		}
	});

	it("shows no name that is too long or has hidden characters", () => {
		expect(cleanName(`a${"b".repeat(100)}`)).toHaveLength(16);
		expect(cleanName("A\u202Ena\n\n Li\u0000")).toBe("Ana Li");
		expect(cleanName(" \u200B ")).toBe("");
	});

	it("sends a removed Guest away, whose browser can't come back", () => {
		const kept: string[] = [];
		const onRemoved = (token: string) => kept.push(token);
		const { clock, host, join } = openRoom({ onRemoved });
		const { session: removed } = join(0, { token: "one" });
		const { session: other } = join(0, { token: "two" });

		host.host?.remove(lobbyOf(removed).playerId);
		clock.advance(1);
		expect(problemOf(removed)).toBe("removed");
		for (const session of [host, other]) {
			expect(playersOf(session)).toEqual(["blue knight", "blue archer"]);
		}
		expect(problemOf(join(0, { token: "one" }).session)).toBe("removed");
		expect(problemOf(join(0, { token: "three" }).session)).toBeNull();
		expect(kept).toEqual(["one"]);

		// Not even after the Host has refreshed the page.
		const later = openRoom({ removed: kept });
		expect(problemOf(later.join(0, { token: "one" }).session)).toBe("removed");
	});

	it("never lets the Host remove themself", () => {
		const { host } = openRoom();
		host.host?.remove(lobbyOf(host).playerId);
		expect(playersOf(host)).toEqual(["blue knight"]);
	});

	it("ignores what isn't a message, or comes from someone who isn't in", () => {
		const { clock, network, host } = openRoom();
		const { transport } = network.guest();
		transport.open({
			open: () => {
				const connection = transport.connect({
					open: () => {
						for (const message of [
							null,
							"sit",
							{ type: "sit", seat: RED.mage },
							{ type: "rename", name: "Eve" },
							{ type: "start" },
							{ type: "hello", version: PROTOCOL_VERSION, name: 7 },
							{ type: "sit", seat: "5" },
							{ type: "rename" },
							{ type: "hello", version: PROTOCOL_VERSION, name: "Twice" },
						]) {
							connection.sendEvent(message);
						}
					},
					event: () => {},
					state: () => {},
					close: () => {},
					fail: () => {},
				});
			},
			lost: () => {},
		});
		clock.advance(5);

		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
		expect(namesOf(host)).toEqual(["", ""]);
	});
});

describe("starting a match", () => {
	it.each([1, 2, 3, 4, 5, 6])("works with %i people, and bots for the rest", (count) => {
		const played = new Set<number>();
		const bots: Bots = {
			chooseInput: (_, seat) => {
				played.add(seat);
				return input({ moveY: 1 });
			},
		};
		const { host, join, play } = openRoom({ bots });
		const guests = Array.from({ length: count - 1 }, () => join().session);
		host.host?.start();
		const everyone = [host, ...guests];
		play(1000, everyone.map((session) => ({ session, does: input() })));

		for (const session of everyone) {
			expect(heroesOf(session)).toEqual(
				SEATS.map(({ team, heroClass }) => `${team} ${heroClass}`),
			);
		}
		const people = host.getState();
		if (people.phase !== "match") throw new Error("There is no match");
		const seats = people.players.map(({ seat }) => seat);
		expect(seats).toHaveLength(count);
		const isBot = ({ id }: { id: number }) => !seats.includes(id);
		expect([...played].sort()).toEqual(SEATS.filter(isBot).map(({ id }) => id));
		for (const { id } of SEATS) {
			expect(heroOf(guests[0] ?? host, id).moving).toBe(isBot({ id }));
		}
	});

	it.each<[TeamSize, number, number, string[]]>([
		[1, BLUE.mage, RED.archer, ["blue mage", "red archer"]],
		[
			2,
			BLUE.mage,
			BLUE.archer,
			["blue archer", "blue mage", "red knight", "red archer"],
		],
		[
			2,
			BLUE.knight,
			RED.mage,
			["blue knight", "blue archer", "red knight", "red mage"],
		],
	])("fills teams of %i up in order, with people in Seats %i and %i", (teamSize, hosts, guests, heroes) => {
		const { clock, host, join, play } = openRoom();
		const { session: guest } = join();
		host.sit(hosts);
		guest.sit(guests);
		clock.advance(1);
		host.host?.setTeamSize(teamSize);
		host.host?.start();
		play(300, [{ session: guest }]);

		expect(heroesOf(host)).toEqual(heroes);
		expect(heroesOf(guest)).toEqual(heroes);
	});

	it("gives a bot the class that the Host swaps it to", () => {
		const { clock, host, join, play } = openRoom();
		const { session: guest } = join();
		guest.sit(BLUE.archer);
		host.host?.setTeamSize(2);
		clock.advance(1);
		// Blue has no bots, and Red has a Knight and an Archer.
		host.host?.swapBot(BLUE.knight);
		host.host?.swapBot(BLUE.mage);
		host.host?.swapBot(RED.mage);
		host.host?.start();
		play(300, [{ session: guest }]);
		const blue = ["blue knight", "blue archer"];
		expect(heroesOf(guest)).toEqual([...blue, "red knight", "red archer"]);

		host.host?.endMatch();
		host.host?.swapBot(RED.knight);
		host.host?.start();
		play(300, [{ session: guest }]);
		expect(heroesOf(guest)).toEqual([...blue, "red archer", "red mage"]);

		// It stays for the next match, unless a player takes that class.
		host.host?.endMatch();
		clock.advance(1);
		guest.sit(RED.mage);
		clock.advance(1);
		host.host?.start();
		play(300, [{ session: guest }]);
		expect(heroesOf(guest)).toEqual([...blue, "red archer", "red mage"]);
	});

	it("goes through every class for the only bot of a team", () => {
		const { clock, host } = openRoom();
		host.host?.setTeamSize(1);
		const classes: string[] = [];
		for (let i = 0; i < 4; i++) {
			host.host?.start();
			clock.advance(300);
			const bot = heroesOf(host)?.[1] ?? "";
			classes.push(bot);
			host.host?.endMatch();
			const seat = SEATS.find(
				({ team, heroClass }) => `${team} ${heroClass}` === bot,
			);
			host.host?.swapBot(seat?.id ?? -1);
		}
		expect(classes).toEqual([
			"red knight",
			"red archer",
			"red mage",
			"red knight",
		]);
	});

	it("gives the bots the level that the Host picks", () => {
		const levels = new Set<string>();
		const bots: Bots = {
			chooseInput: (_state, _seat, level) => {
				levels.add(level);
				return input();
			},
		};
		const { clock, host, join } = openRoom({ bots });
		const { session: guest } = join();
		expect(lobbyOf(guest).settings.difficulty).toBe("normal");
		host.host?.setDifficulty("easy");
		clock.advance(1);
		expect(lobbyOf(guest).settings.difficulty).toBe("easy");

		host.host?.start();
		clock.advance(300);
		expect([...levels]).toEqual(["easy"]);
	});

	it("fixes the Seats and settings until everyone is back in the lobby", () => {
		const { clock, host, join } = openRoom();
		const { session: guest } = join(20);
		host.host?.start();
		// It is still in the lobby when it asks.
		guest.sit(RED.mage);
		host.sit(BLUE.mage);
		host.host?.setTeamSize(1);
		host.host?.setDifficulty("easy");
		clock.advance(300);
		host.host?.endMatch();
		clock.advance(300);

		for (const session of [host, guest]) {
			expect(playersOf(session)).toEqual(["blue knight", "red knight"]);
			expect(lobbyOf(session).settings).toMatchObject({
				teamSize: 3,
				difficulty: "normal",
			});
		}

		guest.sit(BLUE.knight);
		host.sit(RED.mage);
		clock.advance(300);
		guest.sit(BLUE.knight);
		clock.advance(300);
		host.host?.start();
		clock.advance(300);
		guest.control(input({ moveY: 1 }));
		clock.advance(100);
		expect(playersOf(guest)).toEqual(["red mage", "blue knight"]);
		expect(heroOf(host, BLUE.knight).moving).toBe(true);
	});
});

describe("a match in a Room", () => {
	it("shows five Guests the same fight as the Host", () => {
		const { clock, host, join, play } = openRoom();
		const guests = [10, 20, 40, 80, 120].map((delay) => join(delay).session);
		host.host?.start();
		clock.advance(300);

		// Both Knights stand face to face, and only the Host's attacks.
		const everyone = [host, ...guests];
		const deaths = everyone.map(() => new Set<number>());
		const seconds = 25;
		play(
			seconds * 1000,
			[
				{ session: host, does: input({ buttons: attack }) },
				...guests.map((session) => ({ session, does: input() })),
			],
			() => {
				for (const [index, session] of everyone.entries()) {
					deaths[index]?.add(heroOf(session, RED.knight).deaths);
				}
			},
		);
		// Nothing more happens, so that the ones behind can see it all.
		play(1000, everyone.map((session) => ({ session, does: input() })));

		const score = (session: RoomSession) =>
			session.look()?.state.heroes.map(({ id, kills, deaths, death, health }) => ({
				id,
				kills,
				deaths,
				isDead: death !== null,
				health: Math.round(health),
			}));
		expect(heroOf(host, BLUE.knight).kills).toBeGreaterThanOrEqual(1);
		expect(heroOf(host, RED.knight).deaths).toBe(heroOf(host, BLUE.knight).kills);
		for (const guest of guests) expect(score(guest)).toEqual(score(host));
		for (const seen of deaths) expect(seen).toEqual(deaths[0]);
	});

	it("moves every Hero as its own player wants", () => {
		const { clock, host, join, play } = openRoom();
		const { session: red } = join(50);
		const { session: archer } = join(50);
		host.host?.start();
		clock.advance(300);
		const before = [RED.knight, BLUE.archer].map((id) => heroOf(host, id));

		play(1000, [
			{ session: red, does: input({ moveX: 1 }) },
			{ session: archer, does: input({ moveY: -1, moveX: -1 }) },
		]);

		const after = [RED.knight, BLUE.archer].map((id) => heroOf(host, id));
		expect(after[0]?.x).toBeGreaterThan((before[0]?.x ?? 0) + 100);
		expect(after[0]?.y).toBe(before[0]?.y);
		expect(after[1]?.x).toBeLessThan((before[1]?.x ?? 0) - 50);
		expect(heroOf(host, BLUE.knight).moving).toBe(false);
	});

	it("counts a press that is shorter than a step", () => {
		const { clock, host, join } = openRoom();
		const { session } = join(20);
		host.host?.start();
		clock.advance(300);

		session.control(input({ buttons: attack }));
		session.control(input());
		clock.advance(150);

		expect(heroOf(host, RED.knight).attack).not.toBeNull();
	});

	it("stops a Hero whose player is away, such as in a hidden tab", () => {
		const { clock, host, join, play } = openRoom();
		const { session } = join();
		host.host?.start();
		play(300, [{ session, does: input({ moveY: 1 }) }]);
		expect(heroOf(host, RED.knight).moving).toBe(true);

		clock.advance(roomTimeouts.inputStaleAfter + 100);
		expect(heroOf(host, RED.knight).moving).toBe(false);
	});

	it("draws a Guest about 100 ms behind the newest state", () => {
		const { clock, host, join, play } = openRoom();
		const { session } = join(60);
		host.host?.start();
		play(3000, [{ session }]);

		const behind =
			((stepOf(host) - stepOf(session)) * 1000) / STEPS_PER_SECOND;
		// On top of the time that a state takes to come.
		const expected = 60 + drawBehind.guest - drawBehind.host;
		expect(Math.abs(behind - expected)).toBeLessThan(20);
		// It moves with the clock and not only with each state.
		const before = stepOf(session);
		clock.advance(10);
		expect(stepOf(session) - before).toBeCloseTo(0.3);
	});

	it("never goes back when states come late and out of order", () => {
		const { clock, host, join, play } = openRoom();
		const { session, line } = join(20);
		let turn = 0;
		// Every third one takes long enough for the next ones to overtake it.
		line.delay = () => (turn++ % 3 === 0 ? 180 : 20);
		host.host?.start();
		clock.advance(500);

		let last = -1;
		let stood = 0;
		play(5000, [{ session, does: input({ moveX: 1 }) }], () => {
			const step = stepOf(session);
			expect(step).toBeGreaterThanOrEqual(last);
			if (step === last) stood++;
			last = step;
		});
		expect(stepOf(host) - last).toBeLessThan(10);
		// That is more than the 100 ms can hide, and still fewer than one frame in
		// ten shows the same as the one before it.
		expect(stood).toBeLessThan(30);
	});

	it("skips states for a slow Guest, who then sees the newest one", () => {
		const { clock, host, join, play } = openRoom();
		const { session: slow, line } = join();
		const { session: fast } = join();
		host.host?.start();
		clock.advance(300);

		line.stall(true);
		const stoppedAt = stepOf(slow);
		play(5000, [{ session: slow }, { session: fast }]);
		expect(stepOf(slow)).toBeLessThan(stoppedAt + 10);
		expect(stepOf(host) - stepOf(fast)).toBeLessThan(5);

		line.stall(false);
		play(500, [{ session: slow }, { session: fast }]);
		expect(stepOf(fast) - stepOf(slow)).toBeLessThan(5);
	});

	it("shows everyone each explosion and Frost once", () => {
		const { clock, host, join, play } = openRoom();
		// The Blue Mage is the fifth.
		const guests = Array.from({ length: 4 }, () => join(30).session);
		const mage = guests[3];
		if (!mage) throw new Error("There is no Mage");
		host.host?.start();
		clock.advance(300);

		const everyone = [host, ...guests];
		const seen = everyone.map((): MatchEvent[] => []);
		const watch = () => {
			for (const [index, session] of everyone.entries()) {
				seen[index]?.push(...(session.look()?.events ?? []));
			}
		};
		play(
			2500,
			[
				{
					session: mage,
					does: input({ buttons: { attack: false, q: true, e: true } }),
				},
			],
			watch,
		);

		for (const events of seen) {
			const count = (type: MatchEvent["type"]) =>
				events.filter((event) => event.type === type).length;
			expect(count("fireball-exploded")).toBe(1);
			expect(count("ability-used")).toBe(2);
		}
	});

	it("lets everyone buy gear, which all the others see", () => {
		const { clock, host, join, play } = openRoom({ map: wideBases });
		const { session: buyer } = join(30);
		const { session: other } = join(80);
		host.host?.start();
		const everyone = [{ session: host }, { session: buyer }, { session: other }];
		const gearOf = (id: number) =>
			[host, buyer, other].map((session) => heroOf(session, id).gear);
		const nothing = { weapon: 0, armour: 0, boots: 0 };
		const gold = (id: number) => heroOf(host, id).gold;

		// Nobody has enough yet, so the Host turns this down.
		clock.advance(60_000);
		buyer.control(input({ buy: "boots" }));
		play(1000, everyone);
		expect(gearOf(RED.knight)).toEqual([nothing, nothing, nothing]);

		clock.advance(120_000);
		play(100, everyone);
		const before = { host: gold(BLUE.knight), buyer: gold(RED.knight) };
		expect(before.buyer).toBeGreaterThanOrEqual(250);
		buyer.control(input({ buy: "boots" }));
		host.control(input({ buy: "armour" }));
		play(1000, everyone);

		const boots = { ...nothing, boots: 1 };
		const armour = { ...nothing, armour: 1 };
		expect(gearOf(RED.knight)).toEqual([boots, boots, boots]);
		expect(gearOf(BLUE.knight)).toEqual([armour, armour, armour]);
		expect(gold(RED.knight)).toBeLessThan(before.buyer - 240);
		expect(gold(BLUE.knight)).toBeLessThan(before.host - 240);
		// One press is one purchase, however long the Guest goes on playing.
		play(3000, [{ session: buyer, does: input() }]);
		expect(heroOf(host, RED.knight).gear).toEqual(boots);
	});

	it("lets nobody buy outside their base, however rich", () => {
		const { clock, host, join, play } = openRoom();
		const { session: buyer } = join(30);
		host.host?.start();
		clock.advance(200_000);
		expect(heroOf(host, RED.knight).gold).toBeGreaterThanOrEqual(250);
		buyer.control(input({ buy: "boots" }));
		play(1000, [{ session: host }, { session: buyer }]);

		expect(heroOf(host, RED.knight).gear.boots).toBe(0);
		expect(heroOf(buyer, RED.knight).gear.boots).toBe(0);
	});

	it("starts another match without the gold and gear of the last", () => {
		const { clock, host, play } = openRoom({ map: wideBases });
		host.host?.start();
		clock.advance(200_000);
		host.control(input({ buy: "weapon" }));
		play(200, [{ session: host }]);
		expect(heroOf(host, BLUE.knight).gear.weapon).toBe(1);

		host.host?.endMatch();
		host.host?.start();
		play(200, [{ session: host }]);
		expect(heroOf(host, BLUE.knight)).toMatchObject({
			gold: 0,
			gear: { weapon: 0, armour: 0, boots: 0 },
		});
	});

	it("goes on with a bot for a Guest who left", () => {
		const bots: Bots = { chooseInput: () => input({ moveY: 1 }) };
		const { clock, host, join, play } = openRoom({ bots });
		const { session: leaver } = join();
		const { session: stayer } = join();
		host.host?.start();
		clock.advance(300);

		leaver.leave();
		play(1000, [{ session: stayer, does: input({ moveX: -1 }) }]);

		expect(playersOf(stayer)).toEqual(["blue knight", "blue archer"]);
		expect(heroOf(stayer, BLUE.archer).moving).toBe(true);
		expect(heroOf(stayer, RED.knight).moving).toBe(true);
		expect(stepOf(stayer)).toBeGreaterThan(30);
	});

	it("is over for the Guests when the Host is gone", () => {
		const { clock, host, join } = openRoom();
		const { session } = join();
		host.host?.start();
		clock.advance(300);

		host.leave();
		clock.advance(1);
		expect(problemOf(session)).toBe("host-lost");
	});

	it("goes on when only the server is lost", () => {
		const { clock, network, host, join, play } = openRoom();
		const { session } = join();
		host.host?.start();
		clock.advance(300);

		network.loseServer();
		play(10_000, [{ session }]);
		expect(session.getState().phase).toBe("match");
		expect(stepOf(session)).toBeGreaterThan(290);
	});

	it("ends for everyone, and leads back to the lobby and to another", () => {
		const { clock, host, join, play } = openRoom();
		const { session, line } = join();
		host.host?.start();
		clock.advance(balance.match.length * 1000 - 5000);
		// Even the last state is skipped at first.
		line.stall(true);
		play(7000, [{ session }]);
		expect(host.look()?.state.result).not.toBeNull();
		expect(session.look()?.state.result).toBeNull();
		line.stall(false);
		play(500, [{ session }]);

		expect(session.look()?.state.result).toEqual(host.look()?.state.result);

		host.host?.endMatch();
		clock.advance(1);
		expect(session.getState().phase).toBe("lobby");
		expect(session.look()).toBeNull();

		host.host?.start();
		play(300, [{ session }]);
		expect(session.getState()).toMatchObject({ phase: "match", match: 2 });
		expect(stepOf(session)).toBeLessThan(15);
		expect(session.look()?.state.result).toBeNull();
	});
});

it("a backed-up Guest never has much waiting", () => {
	const { clock, network } = openRoom();
	// Counted at the transport, because a session doesn't show it.
	const { transport, line } = network.guest();
	let backlog = 0;
	const host = createHost(clock, {
		...network.host(),
		open: (handlers) =>
			network.host().open({
				...handlers,
				accept: (connection) =>
					handlers.accept({
						...connection,
						get backlog() {
							backlog = Math.max(backlog, connection.backlog);
							return connection.backlog;
						},
					}),
			}),
	});
	clock.advance(1);
	createGuestSession({ transport, clock, name: "", token: "browser" });
	clock.advance(1);
	line.stall(true);
	host.host?.start();
	clock.advance(60_000);

	expect(backlog).toBeGreaterThan(0);
	expect(backlog).toBeLessThan(BACKED_UP_BYTES * 1.5);
});
