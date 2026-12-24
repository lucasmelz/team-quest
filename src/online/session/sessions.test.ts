import { describe, expect, it } from "vitest";
import { balance } from "../../sim/balance";
import type { HeroInput, HeroState, MatchEvent } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import { BACKED_UP_BYTES, drawBehind, roomTimeouts } from "../config";
import { createFakeClock } from "./fakeClock";
import { createFakeNetwork } from "./fakeNetwork";
import { createGuestSession } from "./guestSession";
import { createHostSession } from "./hostSession";
import type { RoomSession } from "./room";
import { testMap } from "./testMap";

const FRAME = 1000 / 60;

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false, q: false, e: false },
	...changes,
});
const attack = { attack: true, q: false, e: false };

/** A Room on an in-memory network, with its Host already there. */
const openRoom = () => {
	const clock = createFakeClock();
	const network = createFakeNetwork(clock);
	const host = createHostSession({
		transport: network.host(),
		clock,
		startTicking: clock.startTicking,
		map: testMap,
		createSeed: () => 1,
	});
	/** Another browser opens the Room's link. */
	const join = (delay = 0, version?: number) => {
		const { transport, line } = network.guest(delay);
		const session = createGuestSession({ transport, clock, version });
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

const problemOf = (session: RoomSession) => {
	const state = session.getState();
	return state.phase === "closed" ? state.problem : null;
};
const playersOf = (session: RoomSession) => {
	const state = session.getState();
	if (state.phase !== "lobby" && state.phase !== "match") return [];
	return state.players.map(({ team, heroClass }) => `${team} ${heroClass}`);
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
		expect(playersOf(host)).toEqual(["blue knight", "red knight", "blue archer"]);
	});

	it("needs the same version of the game", () => {
		const { host, join } = openRoom();

		expect(problemOf(join(0, 999).session)).toBe("version");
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
		});
		clock.advance(5000);
		createHostSession({
			transport: network.host(),
			clock,
			startTicking: clock.startTicking,
			map: testMap,
			createSeed: () => 1,
		});
		clock.advance(roomTimeouts.redialEvery + 1);

		expect(guest.getState()).toMatchObject({ phase: "lobby", playerId: 1 });
	});

	it("keeps trying while the server doesn't answer, but not forever", () => {
		for (const comesBack of [true, false]) {
			const clock = createFakeClock();
			const network = createFakeNetwork(clock);
			network.serverAnswers = false;
			const host = createHostSession({
				transport: network.host(),
				clock,
				startTicking: clock.startTicking,
				map: testMap,
				createSeed: () => 1,
			});
			clock.advance(roomTimeouts.signallingGiveUpAfter / 2);
			expect(host.getState().phase).toBe("connecting");

			network.serverAnswers = comesBack;
			clock.advance(roomTimeouts.signallingGiveUpAfter);
			if (comesBack) expect(host.getState().phase).toBe("lobby");
			else expect(problemOf(host)).toBe("could-not-connect");
		}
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
					deaths[index]?.add(heroOf(session, 1).deaths);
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
		expect(heroOf(host, 0).kills).toBeGreaterThanOrEqual(1);
		expect(heroOf(host, 1).deaths).toBe(heroOf(host, 0).kills);
		for (const guest of guests) expect(score(guest)).toEqual(score(host));
		for (const seen of deaths) expect(seen).toEqual(deaths[0]);
	});

	it("moves every Hero as its own player wants", () => {
		const { clock, host, join, play } = openRoom();
		const { session: red } = join(50);
		const { session: archer } = join(50);
		host.host?.start();
		clock.advance(300);
		const before = [1, 2].map((id) => heroOf(host, id));

		play(1000, [
			{ session: red, does: input({ moveX: 1 }) },
			{ session: archer, does: input({ moveY: -1, moveX: -1 }) },
		]);

		const after = [1, 2].map((id) => heroOf(host, id));
		expect(after[0]?.x).toBeGreaterThan((before[0]?.x ?? 0) + 100);
		expect(after[0]?.y).toBe(before[0]?.y);
		expect(after[1]?.x).toBeLessThan((before[1]?.x ?? 0) - 50);
		expect(heroOf(host, 0).moving).toBe(false);
	});

	it("counts a press that is shorter than a step", () => {
		const { clock, host, join } = openRoom();
		const { session } = join(20);
		host.host?.start();
		clock.advance(300);

		session.control(input({ buttons: attack }));
		session.control(input());
		clock.advance(150);

		expect(heroOf(host, 1).attack).not.toBeNull();
	});

	it("stops a Hero whose player is away, such as in a hidden tab", () => {
		const { clock, host, join, play } = openRoom();
		const { session } = join();
		host.host?.start();
		play(300, [{ session, does: input({ moveY: 1 }) }]);
		expect(heroOf(host, 1).moving).toBe(true);

		clock.advance(roomTimeouts.inputStaleAfter + 100);
		expect(heroOf(host, 1).moving).toBe(false);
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

	it("goes on without a Guest who left", () => {
		const { clock, host, join, play } = openRoom();
		const { session: leaver } = join();
		const { session: stayer } = join();
		host.host?.start();
		clock.advance(300);

		leaver.leave();
		play(1000, [{ session: stayer, does: input({ moveX: -1 }) }]);

		expect(playersOf(stayer)).toEqual(["blue knight", "blue archer"]);
		expect(heroOf(stayer, 2).moving).toBe(true);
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
	const host = createHostSession({
		transport: {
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
		},
		clock,
		startTicking: clock.startTicking,
		map: testMap,
		createSeed: () => 1,
	});
	clock.advance(1);
	createGuestSession({ transport, clock });
	clock.advance(1);
	line.stall(true);
	host.host?.start();
	clock.advance(60_000);

	expect(backlog).toBeGreaterThan(0);
	expect(backlog).toBeLessThan(BACKED_UP_BYTES * 1.5);
});
