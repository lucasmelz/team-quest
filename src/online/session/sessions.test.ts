import { describe, expect, it } from "vitest";
import { balance } from "../../sim/balance";
import type { Bots } from "../../sim/bots";
import { maxHealth } from "../../sim/gear";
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
import type { LastSave, SavedRoom } from "./savedRoom";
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
			map: options.map ?? testMap,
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
			map: testMap,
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
			const { clock, network, join } = openRoom();
			network.loseServer();
			network.serverAnswers = false;
			const { session } = join();
			expect(session.getState()).toEqual({
				phase: "connecting",
				waitingFor: "server",
			});
			clock.advance(roomTimeouts.signallingGiveUpAfter / 2);
			expect(session.getState().phase).toBe("connecting");

			network.serverAnswers = comesBack;
			clock.advance(roomTimeouts.signallingGiveUpAfter);
			if (comesBack) expect(session.getState().phase).toBe("lobby");
			else expect(problemOf(session)).toBe("no-server");
		}
	});

	it("says after a while who doesn't answer", () => {
		for (const waitingFor of ["server", "host"] as const) {
			const { clock, network, join } = openRoom();
			network.serverIsSilent = waitingFor === "server";
			network.ignoresDials = true;
			const { session } = join();
			clock.advance(roomTimeouts.stillTryingAfter - 10);
			expect(session.getState()).toEqual({
				phase: "connecting",
				waitingFor: null,
			});
			clock.advance(20);
			expect(session.getState()).toEqual({ phase: "connecting", waitingFor });
		}
	});

	it("blames the server if it is gone before the Host answers", () => {
		const { clock, network, join } = openRoom();
		network.ignoresDials = true;
		const { session } = join();
		network.loseServer();
		network.serverAnswers = false;
		clock.advance(roomTimeouts.joinGiveUpAfter);
		expect(problemOf(session)).toBe("no-server");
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
		expect(lobbyOf(guest).settings.difficulty).toBe("medium");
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
				difficulty: "medium",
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

	it("tells everyone of each attack, ability and explosion once", () => {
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
		host.control(input({ buttons: attack }));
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
			expect(count("attack-started")).toBe(1);
			// Nothing of a Guest needs it.
			if (events !== seen[0]) expect(count("shot-fired")).toBe(0);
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

	it("is over for the Guests when the Host is gone", () => {
		const { clock, host, join } = openRoom();
		const { session } = join();
		host.host?.start();
		clock.advance(300);

		host.leave();
		clock.advance(1);
		expect(problemOf(session)).toBe("ended");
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

/** Bots that walk down, to tell them from players. */
const walkingBots: Bots = { chooseInput: () => input({ moveY: 1 }) };

/** The Seats that `session` sees bots in, during a match or before joining it. */
const botsOf = (session: RoomSession) => {
	const state = session.getState();
	return "bots" in state ? state.bots : [];
};
/** The Seats that a newcomer can take. */
const openTo = (session: RoomSession) => {
	const state = session.getState();
	if (state.phase !== "choosing") throw new Error(`In phase ${state.phase}`);
	return state.open;
};

describe("a player who is away during a match", () => {
	/** A match with the Host and one Guest, the Red Knight, who both play. */
	const startMatch = (options: Parameters<typeof openRoom>[0] = {}) => {
		const room = openRoom({ bots: walkingBots, ...options });
		const { session: guest } = room.join(0, { token: "guest" });
		room.host.host?.start();
		const hosts = { session: room.host, does: input() };
		const guests = { session: guest, does: input() };
		room.play(300, [hosts, guests]);
		return { ...room, guest, hosts, guests };
	};
	const others = SEATS.map(({ id }) => id).filter(
		(id) => id !== BLUE.knight && id !== RED.knight,
	);

	it("is replaced by a bot at once after leaving", () => {
		const { clock, host, guest } = startMatch();
		expect(botsOf(host)).toEqual(others);
		expect(heroOf(host, RED.knight).moving).toBe(false);

		guest.leave();
		clock.advance(100);

		expect(playersOf(host)).toEqual(["blue knight"]);
		expect(botsOf(host)).toContain(RED.knight);
		expect(heroOf(host, RED.knight).moving).toBe(true);
	});

	it("gets the same Hero back after reopening the link", () => {
		const { host, guest, hosts, guests, join, play } = startMatch({
			map: wideBases,
			bots: idleBots,
		});
		// Rich enough for boots, and hurt by the Host's Knight after that.
		play(180_000, [hosts, guests]);
		guest.control(input({ buy: "boots" }));
		play(500, [hosts, guests]);
		const fight = { session: host, does: input({ buttons: attack }) };
		play(900, [fight, guests]);
		play(500, [hosts, guests]);
		const before = heroOf(host, RED.knight);
		expect(before.gear.boots).toBe(1);
		expect(before.health).toBeLessThan(maxHealth(before) - 10);

		guest.leave();
		const { session: back } = join(0, { token: "guest", name: "Bo" });
		play(200, [hosts, { session: back, does: input() }]);

		expect(back.getState()).toMatchObject({ phase: "match", playerId: 1 });
		expect(playersOf(back)).toEqual(["blue knight", "red knight"]);
		expect(botsOf(host)).toEqual(others);
		const after = heroOf(back, RED.knight);
		expect(after.gear).toEqual(before.gear);
		expect(after.gold).toBeGreaterThanOrEqual(before.gold);
		expect(after.gold).toBeLessThan(before.gold + 5);
		expect(after.deaths).toBe(before.deaths);
		// They recover a little in their base meanwhile.
		expect(after.health).toBeGreaterThanOrEqual(before.health);
		expect(after.health).toBeLessThan(before.health + 25);
		// And it does what they want again.
		const { x } = heroOf(host, RED.knight);
		play(500, [hosts, { session: back, does: input({ moveX: 1 }) }]);
		expect(heroOf(host, RED.knight).x).toBeGreaterThan(x + 30);
	});

	it("has a minute before someone else can take the Hero", () => {
		const { clock, guest, host, hosts, join, play } = startMatch();
		guest.leave();
		const { session: late } = join(0, { token: "late" });
		expect(openTo(late)).toEqual(others);
		// The Host doesn't trust what a Guest asks for.
		late.sit(RED.knight);
		play(roomTimeouts.holdHeroFor - 1000, [hosts]);
		expect(openTo(late)).toEqual(others);

		play(1100, [hosts]);
		expect(openTo(late)).toContain(RED.knight);
		late.sit(RED.knight);
		clock.advance(1);
		expect(late.getState()).toMatchObject({ phase: "match", playerId: 2 });

		// Whose Hero it was can only choose another one now.
		const { session: back } = join(0, { token: "guest" });
		expect(openTo(back)).toEqual(others);
		back.sit(RED.mage);
		clock.advance(1);
		expect(playersOf(host)).toEqual(["blue knight", "red knight", "red mage"]);
	});

	it("still gets the Hero back later if nobody took it", () => {
		const { guest, host, hosts, join, play } = startMatch();
		guest.leave();
		play(roomTimeouts.holdHeroFor * 2, [hosts]);

		join(0, { token: "guest" });
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
	});

	it("is replaced after 3 s of silence, until they are heard again", () => {
		const { host, hosts, guests, play } = startMatch();
		play(roomTimeouts.silentAfter - 200, [hosts]);
		expect(botsOf(host)).toEqual(others);
		play(300, [hosts]);
		expect(botsOf(host)).toContain(RED.knight);
		expect(heroOf(host, RED.knight).moving).toBe(true);
		// They are still in the Room.
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);

		// Being back is enough, without a press.
		play(200, [hosts, guests]);
		expect(botsOf(host)).toEqual(others);
		expect(heroOf(host, RED.knight).moving).toBe(false);
	});

	it("loses the Hero after a minute of silence, but only to someone new", () => {
		const { clock, guest, host, hosts, guests, join, play } = startMatch();
		const { session: late } = join(0, { token: "late" });
		play(roomTimeouts.silentAfter + roomTimeouts.holdHeroFor + 100, [hosts]);
		expect(openTo(late)).toContain(RED.knight);

		// They were only in a hidden tab.
		play(200, [hosts, guests]);
		expect(openTo(late)).toEqual(others);

		play(roomTimeouts.silentAfter + roomTimeouts.holdHeroFor + 100, [hosts]);
		late.sit(RED.knight);
		clock.advance(1);
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
		expect(late.getState()).toMatchObject({ phase: "match", playerId: 2 });
		expect(openTo(guest)).toEqual(others);
		guest.sit(BLUE.mage);
		play(200, [hosts, guests]);
		expect(guest.getState()).toMatchObject({ phase: "match", playerId: 1 });
		expect(botsOf(host)).not.toContain(BLUE.mage);
		expect(stepOf(guest)).toBeGreaterThan(1000);
	});

	it("is covered for by a bot after 30 s without a press", () => {
		const { clock, guest, host, hosts, join, play } = startMatch();
		const pressing = { session: host, does: input({ moveX: -1 }) };
		// Moving the mouse alone doesn't count.
		play(roomTimeouts.idleAfter - 1000, [
			pressing,
			{ session: guest, does: input({ aim: 1 }) },
		]);
		expect(botsOf(host)).toEqual(others);
		const idle = { session: guest, does: input({ aim: 2 }) };
		play(1500, [pressing, idle]);
		for (const session of [host, guest]) {
			expect(botsOf(session)).toEqual([...others, RED.knight].sort());
		}
		expect(heroOf(host, RED.knight).moving).toBe(true);

		// Nobody can take it, however long that lasts.
		play(roomTimeouts.holdHeroFor * 2, [pressing, idle]);
		const { session: late } = join(0, { token: "late" });
		expect(openTo(late)).toEqual(others);
		late.sit(RED.knight);
		clock.advance(1);
		expect(late.getState().phase).toBe("choosing");

		// Any press ends it within a step or two.
		guest.control(input({ buttons: attack }));
		clock.advance(70);
		expect(botsOf(guest)).toEqual(others);
		expect(host.look()?.state.heroes[RED.knight]?.moving).toBe(false);
		play(200, [hosts, idle]);
		expect(botsOf(host)).toEqual(others);
	});

	it("can also be the Host, whose Hero nobody can take", () => {
		const { host, guest, guests, join, play } = startMatch();
		play(roomTimeouts.holdHeroFor * 2, [
			{ session: guest, does: input({ moveX: 1 }) },
		]);
		expect(botsOf(guest)).toEqual([BLUE.knight, ...others]);
		const { session: late } = join(0, { token: "late" });
		expect(openTo(late)).toEqual(others);

		play(200, [{ session: host, does: input({ moveX: 1 }) }, guests]);
		expect(botsOf(guest)).not.toContain(BLUE.knight);
	});

	it("can go on in another tab, but not while the first one plays", () => {
		const { guest, host, hosts, guests, join, play } = startMatch();
		const { session: second } = join(0, { token: "guest" });
		expect(second.getState().phase).toBe("choosing");
		second.leave();

		// A hidden tab, or one that crashed a moment ago.
		play(roomTimeouts.inputStaleAfter + 100, [hosts]);
		const { session: third } = join(0, { token: "guest" });
		expect(third.getState()).toMatchObject({ phase: "match", playerId: 1 });
		expect(problemOf(guest)).toBe("elsewhere");
		play(300, [hosts, { ...guests, session: third }]);
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
		expect(botsOf(host)).toEqual(others);
	});

	it("can't come back after the Host has removed them", () => {
		const { clock, host, guest, join } = startMatch();
		host.host?.remove(1);
		clock.advance(1);
		expect(problemOf(guest)).toBe("removed");
		expect(problemOf(join(0, { token: "guest" }).session)).toBe("removed");
		// Nobody has to wait for them.
		expect(openTo(join().session)).toContain(RED.knight);
	});
});

describe("someone who comes in during a match", () => {
	it("takes over the Hero of a bot, and plays on with it", () => {
		const { clock, host, join, play } = openRoom({ bots: walkingBots });
		const { session: guest } = join(20);
		host.host?.start();
		const both = [host, guest].map((session) => ({ session, does: input() }));
		play(5000, both);

		const { session: late } = join(40, { name: "Cleo" });
		expect(openTo(late)).toEqual([1, 2, 4, 5]);
		expect(late.look()).toBeNull();
		// Neither of these is a bot's.
		late.sit(BLUE.knight);
		late.sit(RED.knight);
		late.sit(17);
		clock.advance(100);
		expect(late.getState().phase).toBe("choosing");

		const before = heroOf(host, BLUE.mage);
		late.sit(BLUE.mage);
		play(300, both);
		play(1000, [...both, { session: late, does: input({ moveX: 1 }) }]);
		for (const session of [host, guest, late]) {
			expect(playersOf(session)).toEqual([
				"blue knight",
				"red knight",
				"blue mage",
			]);
			expect(botsOf(session)).toEqual([1, 4, 5]);
		}
		expect(heroOf(host, BLUE.mage).x).toBeGreaterThan(before.x + 80);
		expect(stepOf(late)).toBeGreaterThan(150);
	});

	it("can type a name before choosing", () => {
		const { clock, host, join } = openRoom();
		host.host?.start();
		const { session: late } = join();
		late.rename("Dan");
		late.sit(BLUE.mage);
		clock.advance(1);
		expect(late.getState()).toMatchObject({
			phase: "match",
			players: [{ name: "" }, { name: "Dan", seat: BLUE.mage }],
		});
	});

	it("doesn't get in if every Hero has a player", () => {
		const { host, join } = openRoom();
		for (let i = 0; i < 5; i++) join();
		host.host?.start();
		expect(problemOf(join().session)).toBe("full");
	});

	it("doesn't get in while the only free Hero is reserved", () => {
		const { clock, host, join, play } = openRoom();
		const { session: guest } = join(0, { token: "guest" });
		host.host?.setTeamSize(1);
		host.host?.start();
		clock.advance(100);
		guest.leave();
		clock.advance(1);

		const hosts = [{ session: host, does: input() }];
		expect(problemOf(join().session)).toBe("full");
		play(roomTimeouts.holdHeroFor, hosts);
		expect(openTo(join().session)).toEqual([RED.knight]);
	});

	it("may be too late for the last Hero", () => {
		const { clock, host, join } = openRoom();
		host.host?.setTeamSize(1);
		host.host?.start();
		const { session: slow } = join(80);
		const { session: fast } = join(20);

		slow.sit(RED.knight);
		fast.sit(RED.knight);
		clock.advance(500);
		expect(fast.getState().phase).toBe("match");
		expect(problemOf(slow)).toBe("full");
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
	});

	it("is in the lobby with everyone else after the match", () => {
		const { clock, host, join } = openRoom();
		join();
		host.host?.start();
		const { session: undecided } = join();
		const { session: late } = join();
		late.sit(RED.mage);
		clock.advance(1);

		host.host?.endMatch();
		clock.advance(1);
		expect(playersOf(undecided)).toEqual([
			"blue knight",
			"red knight",
			"red mage",
			"blue archer",
		]);
		expect(lobbyOf(undecided).playerId).toBe(2);

		// Not everyone may fit in.
		host.host?.remove(1);
		host.host?.remove(2);
		host.host?.setTeamSize(1);
		host.host?.start();
		const [first, second] = [join().session, join().session];
		host.host?.endMatch();
		clock.advance(1);
		expect(first.getState().phase).toBe("closed");
		expect(second.getState().phase).toBe("closed");
		expect(playersOf(late)).toEqual(["blue knight", "red mage"]);
	});

	it("also sees the end of a match that is already over", () => {
		const { clock, host, join, play } = openRoom();
		const { session: guest } = join(0, { token: "guest" });
		host.host?.start();
		clock.advance(balance.match.length * 1000 + 1000);
		expect(host.look()?.state.result).not.toBeNull();

		guest.leave();
		// Nothing more happens, so they get only one state.
		const { session: back } = join(30, { token: "guest" });
		const { session: late } = join(30);
		late.sit(BLUE.mage);
		play(500, [{ session: back }, { session: late }]);
		for (const session of [back, late]) {
			expect(session.look()?.state.result).toEqual(host.look()?.state.result);
		}
	});
});

describe("pausing", () => {
	const isPaused = (session: RoomSession) => {
		const state = session.getState();
		return state.phase === "match" && state.pause === "by-choice";
	};

	it("stops the match for someone who is alone", () => {
		const { host, play } = openRoom({ bots: walkingBots });
		host.host?.setPaused(true);
		host.host?.start();
		expect(isPaused(host)).toBe(false);
		const hosts = [{ session: host, does: input() }];
		play(2000, hosts);

		host.host?.setPaused(true);
		expect(isPaused(host)).toBe(true);
		const before = host.look()?.state;
		play(60_000, [{ session: host, does: input({ buttons: attack }) }]);
		expect(host.look()?.state).toEqual(before);

		host.host?.setPaused(false);
		expect(stepOf(host)).toBeCloseTo(before?.step ?? -1);
		let last = stepOf(host);
		play(500, hosts, () => {
			expect(stepOf(host)).toBeGreaterThanOrEqual(last);
			last = stepOf(host);
		});
		expect(last - (before?.step ?? 0)).toBeGreaterThan(13);
		expect(last - (before?.step ?? 0)).toBeLessThan(17);
		// The pause was no time without a press, and what was pressed is forgotten.
		expect(botsOf(host)).not.toContain(BLUE.knight);
		expect(heroOf(host, BLUE.knight).attack).toBeNull();
	});

	it("isn't possible with others in the Room", () => {
		const { clock, host, join } = openRoom();
		const { session: guest } = join();
		host.host?.start();
		host.host?.setPaused(true);
		expect(isPaused(host)).toBe(false);

		guest.leave();
		clock.advance(1);
		host.host?.setPaused(true);
		expect(isPaused(host)).toBe(true);

		// Someone who is still choosing would wait for nothing.
		host.host?.setPaused(false);
		join();
		host.host?.setPaused(true);
		expect(isPaused(host)).toBe(false);
	});

	it("isn't offered while someone is choosing", () => {
		const { clock, host, join } = openRoom();
		host.host?.start();
		const isSomeoneChoosing = () => {
			const state = host.getState();
			return state.phase === "match" && state.isSomeoneChoosing;
		};
		expect(isSomeoneChoosing()).toBeFalsy();
		const { session: late } = join();
		expect(isSomeoneChoosing()).toBe(true);
		late.leave();
		clock.advance(1);
		expect(isSomeoneChoosing()).toBeFalsy();
	});

	it("ends when someone comes in or comes back", () => {
		for (const token of ["guest", "late"]) {
			const { clock, host, join, play } = openRoom();
			const { session: guest } = join(0, { token: "guest" });
			host.host?.start();
			clock.advance(1000);
			guest.leave();
			clock.advance(1);
			host.host?.setPaused(true);
			clock.advance(5000);
			const before = stepOf(host);
			expect(isPaused(host)).toBe(true);

			join(0, { token });
			expect(isPaused(host)).toBe(false);
			play(1000, [{ session: host, does: input() }]);
			expect(stepOf(host)).toBeGreaterThan(before + 25);
		}
	});

	it("doesn't end for someone who is turned away", () => {
		const { host, join } = openRoom();
		host.host?.start();
		host.host?.setPaused(true);
		expect(problemOf(join(0, { version: 999 }).session)).toBe("version");
		expect(isPaused(host)).toBe(true);
	});
});

/** A Room whose Host keeps it like a browser does, and can open it again. */
const openKeptRoom = (options: Parameters<typeof openRoom>[0] = {}) => {
	const kept: { at: number; json: string }[] = [];
	let room: ReturnType<typeof openRoom> | null = null;
	const onSave = (saved: SavedRoom | "ended") => {
		kept.push({ at: room?.clock.now() ?? 0, json: JSON.stringify(saved) });
	};
	const opened = (room = openRoom({ onSave, ...options }));
	const { clock, network } = opened;
	/** As the browser gives it to the refreshed page. */
	const lastSave = (): LastSave | null => {
		const last = kept.at(-1);
		return last
			? {
					room: JSON.parse(last.json) as SavedRoom | "ended",
					age: clock.now() - last.at,
				}
			: null;
	};
	/** The Host opens the Room again, in the same tab. */
	const reopen = (changes: Parameters<typeof openRoom>[0] = {}) =>
		createHost(clock, network.host(), {
			onSave,
			saved: lastSave(),
			...options,
			...changes,
		});
	return { ...opened, lastSave, reopen };
};

const pauseOf = (session: RoomSession) => {
	const state = session.getState();
	if (state.phase !== "match") throw new Error(`In phase ${state.phase}`);
	return state.pause;
};

describe("a Host who refreshes the page", () => {
	/** A match with the Host, the Red Knight and the Blue Archer, for 5 s. */
	const startMatch = (options: Parameters<typeof openRoom>[0] = {}) => {
		const room = openKeptRoom({ bots: walkingBots, ...options });
		const { session: red } = room.join(10, { token: "red", name: "Rob" });
		const { session: blue } = room.join(30, { token: "blue" });
		room.host.host?.start();
		const playing = (host: RoomSession) =>
			[host, red, blue].map((session) => ({ session, does: input() }));
		room.play(5000, playing(room.host));
		return { ...room, red, blue, playing };
	};

	it("goes on with the match, with everyone in their Seats", () => {
		const { host, red, blue, clock, reopen, playing, play } = startMatch();
		const before = host.look()?.state;
		host.suspend();
		clock.advance(100);
		for (const session of [red, blue]) {
			expect(pauseOf(session)).toBe("host-away");
			// The match is still on their screens.
			expect(stepOf(session)).toBeGreaterThan(140);
		}
		clock.advance(1400);

		const back = reopen();
		clock.advance(1);
		expect(pauseOf(back)).toBe("players-away");
		const resumedAt = host.look()?.state.step ?? 0;
		expect(stepOf(back)).toBeCloseTo(resumedAt, -1);
		play(3000, playing(back));

		for (const session of [back, red, blue]) {
			expect(session.getState()).toMatchObject({
				phase: "match",
				match: 1,
				pause: null,
				bots: [2, 4, 5],
			});
			expect(playersOf(session).sort()).toEqual([
				"blue archer",
				"blue knight",
				"red knight",
			]);
			expect(stepOf(session)).toBeGreaterThan(before?.step ?? Infinity);
		}
		expect(red.getState()).toMatchObject({ playerId: 1 });
		expect(blue.getState()).toMatchObject({ playerId: 2 });
	});

	it("loses at most a second of play if the tab crashed", () => {
		const { clock, network, host, red, blue, lastSave, reopen, playing, play } =
			startMatch();
		play(700, playing(host));
		const { room } = lastSave() ?? {};
		if (!room || room === "ended") throw new Error("Nothing was saved");
		const step = host.look()?.state.step ?? 0;
		expect(room.match?.state.step).toBeGreaterThan(step - 31);

		// It says nothing any more, and saves nothing.
		const saved = lastSave();
		host.leave();
		network.loseConnections();
		clock.advance(3000);
		const back = reopen({ saved: saved && { ...saved, age: 3000 } });
		// The game of the Host is still loading. The Guests had seen more already.
		clock.advance(3000);
		expect(stepOf(back)).toBe(room.match?.state.step);
		for (const session of [red, blue]) {
			expect(pauseOf(session)).toBe("players-away");
			expect(stepOf(session)).toBe(stepOf(back));
		}
		play(5000, playing(back));
		for (const session of [back, red, blue]) {
			expect(pauseOf(session)).toBeNull();
			expect(stepOf(session)).toBeGreaterThan(step + 30);
		}
		expect(stepOf(back) - stepOf(red)).toBeLessThan(6);
	});

	it("gives everyone their gear, gold and place back", () => {
		const { clock, host, red, reopen, playing, play } = startMatch({
			map: wideBases,
			bots: idleBots,
		});
		play(180_000, playing(host));
		red.control(input({ buy: "boots" }));
		play(500, playing(host));
		const before = heroOf(host, RED.knight);
		expect(before.gear.boots).toBe(1);

		host.suspend();
		clock.advance(1000);
		const back = reopen();
		clock.advance(1);
		expect(heroOf(back, RED.knight)).toEqual(before);
	});

	it("waits a moment for the others, but not for one who stays away", () => {
		const { clock, host, red, blue, reopen, play } = startMatch();
		host.suspend();
		blue.leave();
		clock.advance(1000);
		const back = reopen();
		clock.advance(1);
		const both = [back, red].map((session) => ({ session, does: input() }));
		const step = stepOf(back);

		play(roomTimeouts.playersBackWithin - 500, both);
		for (const session of [back, red]) {
			expect(pauseOf(session)).toBe("players-away");
		}
		expect(stepOf(back)).toBe(step);

		play(1500, both);
		for (const session of [back, red]) {
			expect(pauseOf(session)).toBeNull();
			expect(botsOf(session)).toContain(BLUE.archer);
		}
		expect(stepOf(back)).toBeGreaterThan(step);
	});

	it("finds Guests who were back first", () => {
		const { clock, host, red, blue, reopen, playing, play } = startMatch();
		host.suspend();
		// Both have dialled in vain for a while.
		clock.advance(20_000);
		expect(pauseOf(red)).toBe("host-away");

		const back = reopen();
		play(4000, playing(back));
		for (const session of [back, red, blue]) {
			expect(pauseOf(session)).toBeNull();
		}
		expect(botsOf(back)).toEqual([2, 4, 5]);
	});

	it("is not in time after 30 s, and can't open the Room again later", () => {
		const { clock, host, red, reopen } = startMatch();
		host.suspend();
		clock.advance(roomTimeouts.hostBackWithin - 100);
		expect(pauseOf(red)).toBe("host-away");
		clock.advance(200);
		expect(problemOf(red)).toBe("host-lost");

		for (let i = 0; i < 2; i++) {
			const back = reopen();
			clock.advance(1);
			expect(problemOf(back)).toBe("over");
		}
	});

	it("is not in time either if the server doesn't answer before that", () => {
		const { clock, network, host, reopen } = startMatch();
		host.suspend();
		network.serverAnswers = false;
		clock.advance(10_000);
		const back = reopen();
		clock.advance(roomTimeouts.hostBackWithin - 10_100);
		expect(back.getState().phase).toBe("connecting");
		clock.advance(200);
		expect(problemOf(back)).toBe("over");
	});

	it("goes on alone as soon as the game is there", () => {
		const { clock, host, play, reopen } = openKeptRoom();
		host.host?.start();
		play(2000, [{ session: host, does: input() }]);
		host.suspend();
		clock.advance(500);
		const back = reopen();
		play(2000, []);
		expect(pauseOf(back)).toBe("players-away");
		play(100, [{ session: back, does: input() }]);
		expect(pauseOf(back)).toBeNull();
	});

	it("keeps a pause that they chose", () => {
		const { clock, host, play, reopen } = openKeptRoom();
		host.host?.start();
		play(2000, [{ session: host, does: input() }]);
		host.host?.setPaused(true);
		host.suspend();
		clock.advance(500);
		const back = reopen();
		play(10_000, [{ session: back, does: input() }]);
		expect(pauseOf(back)).toBe("by-choice");
		back.host?.setPaused(false);
		expect(pauseOf(back)).toBeNull();
	});

	it("still has the results of a match that is over", () => {
		const { clock, host, red, blue, reopen, playing, play } = startMatch();
		clock.advance(balance.match.length * 1000);
		const result = host.look()?.state.result;
		expect(result).toBeTruthy();
		host.suspend();
		clock.advance(1000);
		const back = reopen();
		play(4000, playing(back));
		for (const session of [back, red, blue]) {
			expect(pauseOf(session)).toBeNull();
			expect(session.look()?.state.result).toEqual(result);
		}
		back.host?.endMatch();
		clock.advance(100);
		expect(lobbyOf(red).players).toHaveLength(3);
	});

	it("keeps the lobby, its settings and the Seats", () => {
		const { clock, host, join, reopen } = openKeptRoom();
		const { session: near } = join(10, { token: "near", name: "Nia" });
		const { session: far } = join(40, { token: "far" });
		near.sit(RED.mage);
		host.sit(BLUE.archer);
		clock.advance(100);
		host.host?.setTeamSize(2);
		host.host?.setDifficulty("easy");
		clock.advance(100);
		const before = lobbyOf(far);

		host.suspend();
		clock.advance(1000);
		expect(near.getState().phase).toBe("reconnecting");
		const back = reopen();
		clock.advance(1);
		// They are only expected yet, but nobody else gets their Seats.
		expect(playersOf(back)).toHaveLength(3);
		join(0, { token: "new" });
		clock.advance(3000);

		for (const session of [back, near, far]) {
			const { players, settings } = lobbyOf(session);
			expect(settings).toEqual(before.settings);
			expect(players).toEqual(expect.arrayContaining([...before.players]));
			expect(players).toHaveLength(4);
		}
		expect(lobbyOf(near).playerId).toBe(1);
	});

	it("frees the Seat of someone who doesn't come back to the lobby", () => {
		const { clock, host, join, reopen } = openKeptRoom();
		const { session: guest } = join();
		host.suspend();
		guest.leave();
		const back = reopen();
		clock.advance(roomTimeouts.hostBackWithin - 1000);
		expect(playersOf(back)).toHaveLength(2);
		clock.advance(2000);
		expect(playersOf(back)).toEqual(["blue knight"]);
	});

	it("can remove someone who is only expected back", () => {
		const { clock, host, join, reopen } = openKeptRoom();
		const { session: guest } = join(0, { token: "guest" });
		host.suspend();
		clock.advance(100);
		const back = reopen();
		clock.advance(1);
		back.host?.remove(1);
		expect(playersOf(back)).toEqual(["blue knight"]);
		clock.advance(3000);
		expect(problemOf(guest)).toBe("removed");
	});

	it("can open a Room again that nobody else was in, at any time", () => {
		const { clock, host, reopen } = openKeptRoom();
		host.sit(RED.mage);
		host.suspend();
		clock.advance(600_000);
		const back = reopen();
		clock.advance(1);
		expect(playersOf(back)).toEqual(["red mage"]);
	});

	it("starts over if the game has changed since", () => {
		const { clock, host, red, reopen } = startMatch();
		host.suspend();
		clock.advance(100);
		const back = reopen({ version: 999 });
		clock.advance(3000);
		expect(playersOf(back)).toEqual(["blue knight"]);
		expect(problemOf(red)).toBe("version");
	});
});

describe("a Host without the server", () => {
	/** Opens a Room while the server is down. */
	const openAlone = () => {
		const clock = createFakeClock();
		const network = createFakeNetwork(clock);
		network.serverAnswers = false;
		return { clock, network, host: createHost(clock, network.host()) };
	};

	it("can play with bots at once, for as long as they like", () => {
		const { clock, host } = openAlone();
		expect(lobbyOf(host).server).toBe("connecting");
		clock.advance(1);
		expect(lobbyOf(host).server).toBe("unreachable");

		host.host?.start();
		clock.advance(2 * roomTimeouts.signallingGiveUpAfter);
		expect(host.getState()).toMatchObject({ phase: "match", pause: null });
		expect(stepOf(host)).toBeGreaterThan(3000);
		host.host?.endMatch();
		expect(lobbyOf(host).server).toBe("unreachable");
	});

	it("can let friends in once the server answers", () => {
		const { clock, network, host } = openAlone();
		clock.advance(30_000);
		network.serverAnswers = true;
		clock.advance(roomTimeouts.signallingRetryEvery + 1);
		expect(lobbyOf(host).server).toBe("reached");

		const guest = createGuestSession({
			transport: network.guest().transport,
			clock,
			map: testMap,
			name: "",
			token: "browser",
		});
		clock.advance(1);
		for (const session of [host, guest]) {
			expect(playersOf(session)).toHaveLength(2);
		}
	});

	it("hears that it is slow, even if it says nothing at all", () => {
		const clock = createFakeClock();
		const network = createFakeNetwork(clock);
		network.serverIsSilent = true;
		const host = createHost(clock, network.host());
		clock.advance(roomTimeouts.stillTryingAfter - 1);
		expect(lobbyOf(host).server).toBe("connecting");
		clock.advance(1);
		expect(lobbyOf(host).server).toBe("unreachable");
	});

	it("keeps everyone in the lobby, who also hear of it", () => {
		const { clock, network, host, join } = openRoom();
		const { session: guest } = join();
		network.loseServer();
		network.serverAnswers = false;
		for (const session of [host, guest]) {
			expect(lobbyOf(session).server).toBe("connecting");
		}
		clock.advance(roomTimeouts.signallingRetryEvery + 1);
		guest.sit(BLUE.mage);
		clock.advance(1);
		for (const session of [host, guest]) {
			expect(lobbyOf(session).server).toBe("unreachable");
			expect(playersOf(session)).toEqual(["blue knight", "blue mage"]);
		}

		network.serverAnswers = true;
		clock.advance(roomTimeouts.signallingRetryEvery + 1);
		for (const session of [host, guest]) {
			expect(lobbyOf(session).server).toBe("reached");
		}
	});

	it("goes on with a match against bots after a refresh", () => {
		const { clock, network, host, play, reopen } = openKeptRoom();
		host.host?.start();
		play(2000, [{ session: host, does: input() }]);
		const step = stepOf(host);
		host.suspend();
		network.serverAnswers = false;
		clock.advance(1000);
		const back = reopen();
		play(3000, [{ session: back, does: input() }]);
		expect(pauseOf(back)).toBeNull();
		expect(stepOf(back)).toBeGreaterThan(step + 30);
	});

	it("is told what the Room waits for after a refresh with Guests", () => {
		const { clock, network, host, join, reopen } = openKeptRoom();
		join();
		host.suspend();
		network.serverAnswers = false;
		const back = reopen();
		clock.advance(1);
		expect(back.getState()).toEqual({
			phase: "connecting",
			waitingFor: "server",
		});
	});
});

describe("a Host without a network", () => {
	const startMatch = (guests = 1) => {
		const room = openKeptRoom({ bots: walkingBots });
		const sessions = Array.from({ length: guests }, () => room.join(20).session);
		room.host.host?.start();
		const everyone = [room.host, ...sessions];
		const playing = everyone.map((session) => ({ session, does: input() }));
		room.play(5000, playing);
		return { ...room, guests: sessions, everyone, playing };
	};

	it("pauses the match for everyone, and goes on 10 s later", () => {
		for (const isLost of [false, true]) {
			const { network, host, everyone, playing, play } = startMatch(2);
			network.plugHost(false);
			play(4000, playing);
			for (const session of everyone) {
				expect(pauseOf(session)).toBe("host-away");
			}
			const step = stepOf(host);
			// The connections may survive that or not.
			if (isLost) network.loseConnections();
			play(6000, playing);
			expect(stepOf(host)).toBe(step);

			network.plugHost(true);
			play(6000, playing);
			for (const session of everyone) {
				expect(pauseOf(session)).toBeNull();
				expect(stepOf(session)).toBeGreaterThan(step + 15);
				expect(playersOf(session)).toHaveLength(3);
				expect(botsOf(session)).toHaveLength(3);
			}
		}
	});

	it("ends the Room for everyone if that takes 40 s", () => {
		const { network, host, guests, playing, play, reopen, clock } = startMatch();
		network.plugHost(false);
		play(40_000, playing);
		expect(problemOf(host)).toBe("over");
		for (const guest of guests) expect(problemOf(guest)).toBe("host-lost");

		network.plugHost(true);
		const back = reopen();
		clock.advance(1);
		expect(problemOf(back)).toBe("over");
	});

	it("plays on if nobody else is there", () => {
		const { clock, network, host, play, playing, guests } = startMatch();
		for (const guest of guests) guest.leave();
		clock.advance(100);
		network.plugHost(false);
		play(60_000, playing.slice(0, 1));
		expect(pauseOf(host)).toBeNull();
		expect(stepOf(host)).toBeGreaterThan(1800);
	});

	it("isn't what a Guest without one looks like", () => {
		const { host, join, play } = openRoom({ bots: walkingBots });
		const { session, line } = join(20);
		host.host?.start();
		const both = [host, session].map((each) => ({
			session: each,
			does: input(),
		}));
		play(1000, both);
		// Nothing of what either says gets through any more.
		line.delay = () => 1_000_000;
		play(10_000, both, () => expect(pauseOf(host)).toBeNull());
		expect(botsOf(host)).toContain(RED.knight);
		expect(stepOf(host)).toBeGreaterThan(300);
	});

	it("isn't what a Guest in a hidden tab looks like", () => {
		const { network, host, play, playing } = startMatch();
		network.loseServer();
		network.serverAnswers = false;
		// A hidden tab sends no input, but still says that it is there.
		play(60_000, playing.slice(0, 1));
		expect(pauseOf(host)).toBeNull();
		expect(botsOf(host)).toContain(RED.knight);
	});
});

describe("a Guest who loses the Host", () => {
	it("goes on as before if they are heard again", () => {
		const { host, join, play } = openRoom();
		const { session, line } = join(20);
		host.host?.start();
		const both = [host, session].map((each) => ({
			session: each,
			does: input(),
		}));
		play(1000, both);
		// Longer than the Host pings, and longer than anyone waits.
		line.delay = () => 4500;
		play(4000, both);
		expect(pauseOf(session)).toBe("host-away");
		line.delay = () => 20;
		play(2000, both);
		expect(pauseOf(session)).toBeNull();
		expect(playersOf(host)).toEqual(["blue knight", "red knight"]);
		expect(stepOf(host) - stepOf(session)).toBeLessThan(6);
	});

	it("tries again if a dial gets no answer", () => {
		const { clock, network, host, join, reopen } = openKeptRoom();
		const { session } = join();
		host.suspend();
		network.ignoresDials = true;
		clock.advance(roomTimeouts.redialEvery + 500);
		network.ignoresDials = false;
		reopen();
		clock.advance(roomTimeouts.redialGiveUpAfter + roomTimeouts.redialEvery);
		expect(session.getState().phase).toBe("lobby");
	});

	it("hears it at once if they left on purpose, also while choosing", () => {
		const { clock, host, join, lastSave, reopen } = openKeptRoom();
		const { session: guest } = join();
		host.host?.start();
		const { session: late } = join();
		expect(late.getState().phase).toBe("choosing");

		host.leave();
		clock.advance(1);
		expect(problemOf(guest)).toBe("ended");
		expect(problemOf(late)).toBe("ended");
		expect(lastSave()?.room).toBe("ended");
		const back = reopen();
		clock.advance(1);
		expect(problemOf(back)).toBe("over");

		// Closing the page after that changes nothing.
		host.suspend();
		expect(lastSave()?.room).toBe("ended");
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
	createGuestSession({ transport, clock, map: testMap, name: "", token: "browser" });
	clock.advance(1);
	line.stall(true);
	host.host?.start();
	clock.advance(60_000);

	expect(backlog).toBeGreaterThan(0);
	expect(backlog).toBeLessThan(BACKED_UP_BYTES * 1.5);
});
