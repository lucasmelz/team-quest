import { describe, expect, it } from "vitest";
import { StepClock } from "../../game/match/StepClock";
import { balance } from "../../sim/balance";
import type { Bots } from "../../sim/bots";
import { createRandom } from "../../sim/random";
import type { MatchMap } from "../../sim/simulation";
import type { HeroInput, HeroState, MatchEvent } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import { createFakeClock } from "./fakeClock";
import { createFakeNetwork } from "./fakeNetwork";
import { createGuestSession } from "./guestSession";
import { createHostSession } from "./hostSession";
import { type Trouble, troubleFrom, withTrouble } from "./poorConnection";
import type { RoomSession } from "./room";
import { testMap } from "./testMap";
import type { GuestTransport } from "./transport";

const FRAME = 1000 / 60;
/** How far a Hero walks in a frame, in pixels. */
const STRIDE = (balance.hero.speed * FRAME) / 1000;

const BLUE_KNIGHT = 0;
const RED_KNIGHT = 3;
const RED_ARCHER = 4;

const POOR: Trouble = { delay: 150, variation: 40, outOfOrder: 0.2 };
const FAR: Trouble = { delay: 150, variation: 0, outOfOrder: 0 };

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false, q: false, e: false },
	...changes,
});
const press = (button: "attack" | "q" | "e") => ({
	attack: false,
	q: false,
	e: false,
	[button]: true,
});

/** The test's map with a wall under the Red Knight, from side to side. */
const walledMap: MatchMap = {
	...testMap,
	grid: {
		...testMap.grid,
		solid: testMap.grid.solid.map(
			(_, tile) => Math.floor(tile / testMap.grid.width) >= 7,
		),
	},
};

/** A match of a Host and one Guest, who draws and plays as in the game. */
const startMatch = ({
	trouble = POOR,
	map = testMap,
	seat = RED_KNIGHT,
	bots = { chooseInput: () => input() },
	seed = 1,
}: {
	trouble?: Trouble;
	map?: MatchMap;
	seat?: number;
	bots?: Bots;
	seed?: number;
} = {}) => {
	const clock = createFakeClock();
	const network = createFakeNetwork(clock);
	const host = createHostSession({
		transport: network.host(),
		clock,
		startTicking: clock.startTicking,
		map,
		bots,
		createSeed: () => 1,
		name: "",
	});
	clock.advance(1);
	const { transport, line } = network.guest(1);
	const guest = createGuestSession({
		transport: withTrouble(transport, clock, trouble, createRandom(seed)),
		clock,
		map,
		name: "",
		token: "guest",
	});
	clock.advance(1000);
	guest.sit(seat);
	clock.advance(1000);
	host.host?.start();

	const heroOf = (session: RoomSession, id = seat): HeroState => {
		const hero = session.look()?.state.heroes.find((each) => each.id === id);
		if (!hero) throw new Error(`Hero ${id} is not in the match`);
		return hero;
	};
	const stepClock = new StepClock();
	const events: { guest: MatchEvent[]; host: MatchEvent[] } = {
		guest: [],
		host: [],
	};
	/** Draws both for some time, and calls `onFrame` with the Guest's own Hero. */
	const play = (
		ms: number,
		does: HeroInput | ((frame: number) => HeroInput),
		onFrame: (hero: HeroState) => void = () => {},
		hostDoes = input(),
	) => {
		for (let frame = 0; frame < ms / FRAME; frame++) {
			clock.advance(FRAME);
			for (const age of stepClock.advance(clock.now()).ages) {
				guest.control(typeof does === "function" ? does(frame) : does, age);
				host.control(hostDoes);
			}
			const shown = guest.look();
			events.guest.push(...(shown?.events ?? []));
			events.host.push(...(host.look()?.events ?? []));
			const hero = shown?.state.heroes.find(({ id }) => id === seat);
			if (hero) onFrame(hero);
		}
	};
	// Until the Host has answered the first inputs.
	play(1500, input());
	return { clock, line, host, guest, heroOf, play, events };
};

/** The largest and the smallest step from each number to the next. */
const strides = (places: readonly number[]) => {
	const all = places.slice(1).map((place, index) => place - (places[index] ?? 0));
	return { least: Math.min(...all), most: Math.max(...all) };
};

describe("a Guest's own Hero, with 150 ms each way", () => {
	it("moves on the next frame, long before the Host's does", () => {
		const { host, guest, heroOf, play } = startMatch();
		const { x } = heroOf(guest);

		// A step can begin up to two frames after a key is pressed.
		play(3 * FRAME, input({ moveX: 1 }));

		expect(heroOf(guest).x).toBeGreaterThan(x);
		expect(heroOf(guest).moving).toBe(true);
		expect(heroOf(host).x).toBe(x);
	});

	it("walks evenly on open ground, however uneven the connection is", () => {
		for (const seed of [1, 2, 3, 4, 5]) {
			const { guest, heroOf, play } = startMatch({ seed });
			play(2 * FRAME, input({ moveX: 1 }));
			const places = [heroOf(guest).x];
			play(2500, input({ moveX: 1 }), ({ x }) => places.push(x));

			const { least, most } = strides(places);
			expect(least).toBeGreaterThan(STRIDE * 0.5);
			expect(most).toBeLessThan(STRIDE * 1.5);
		}
	});

	it("slides evenly along a wall, and never into it", () => {
		for (const seed of [1, 2, 3]) {
			const { guest, heroOf, play } = startMatch({ map: walledMap, seed });
			play(500, input({ moveY: 1 }));
			const wall = heroOf(guest).y;
			const [xs, ys]: [number[], number[]] = [[], []];
			play(2000, input({ moveX: 1, moveY: 1 }), ({ x, y }) => {
				xs.push(x);
				ys.push(y);
			});

			for (const y of ys) expect(y).toBeCloseTo(wall, 1);
			const { least, most } = strides(xs.slice(2));
			// Walking diagonally, only a part of the speed goes along the wall.
			expect(least).toBeGreaterThan(STRIDE * Math.SQRT1_2 * 0.5);
			expect(most).toBeLessThan(STRIDE * Math.SQRT1_2 * 1.5);
		}
	});

	it("ends up where the Host has it, whatever the player did", () => {
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			const { host, guest, heroOf, play } = startMatch({
				map: walledMap,
				seat: RED_ARCHER,
				seed,
			});
			const random = createRandom(seed + 100);
			const side = () => (Math.floor(random() * 3) - 1) as -1 | 0 | 1;
			for (let turn = 0; turn < 20; turn++) {
				const does = input({
					moveX: side(),
					moveY: side(),
					aim: random() * 6,
					buttons: {
						attack: random() < 0.3,
						q: random() < 0.1,
						e: random() < 0.3,
					},
				});
				play(100 + random() * 300, does);
			}
			play(2500, input());

			const [mine, theirs] = [heroOf(guest), heroOf(host)];
			expect(mine.x).toBeCloseTo(theirs.x, 0);
			expect(mine.y).toBeCloseTo(theirs.y, 0);
			expect(theirs.x).not.toBe(700);
		}
	});

	it("needs no correction at all while nothing unforeseen happens", () => {
		const { host, guest, heroOf, play } = startMatch({
			trouble: FAR,
			seat: RED_ARCHER,
		});
		// Each place the Guest saw is one the Host sees too, a moment later.
		const [ahead, behind]: [number[], number[]] = [[], []];
		const does = (frame: number) =>
			input({
				moveX: frame % 60 < 30 ? 1 : -1,
				moveY: frame % 90 < 40 ? 1 : 0,
				buttons: frame % 70 < 10 ? press("attack") : input().buttons,
			});
		play(3000, does, ({ x }) => {
			ahead.push(x);
			behind.push(heroOf(host).x);
		});
		play(1000, input(), () => behind.push(heroOf(host).x));

		const farthest = Math.max(...ahead);
		// Neither is drawn exactly where the Hero turned round.
		expect(Math.abs(Math.max(...behind) - farthest)).toBeLessThan(STRIDE);
		expect(Math.abs(Math.min(...behind) - Math.min(...ahead))).toBeLessThan(STRIDE);
		expect(heroOf(guest).x).toBeCloseTo(heroOf(host).x, 1);
	});

	it("rolls at once, and as far as the Host says", () => {
		const { host, guest, heroOf, play } = startMatch({ seat: RED_ARCHER });
		const { x } = heroOf(guest);
		play(3 * FRAME, input({ aim: Math.PI, buttons: press("e") }));
		expect(heroOf(guest).dash).toMatchObject({ ability: "roll" });
		expect(heroOf(guest).cooldowns.e).toBeGreaterThan(0);
		expect(heroOf(host).dash).toBeNull();

		play(300, input());
		expect(heroOf(guest).x).toBeCloseTo(x - balance.archer.roll.distance, 0);
		play(1000, input());
		expect(heroOf(host).x).toBeCloseTo(x - balance.archer.roll.distance, 0);
		expect(heroOf(guest).x).toBeCloseTo(heroOf(host).x, 0);
	});

	it("charges and attacks at once, but hurts nobody before the Host says so", () => {
		for (const button of ["q", "attack"] as const) {
			const { guest, heroOf, play } = startMatch();
			const full = heroOf(guest, BLUE_KNIGHT).health;
			const does = input({ aim: Math.PI, buttons: press(button) });
			play(3 * FRAME, does);
			const own = heroOf(guest);
			expect(button === "q" ? own.dash : own.attack).not.toBeNull();

			// Its hit is due by now, but only here.
			play(300, input({ aim: Math.PI }));
			expect(heroOf(guest, BLUE_KNIGHT).health).toBe(full);
			play(1000, input({ aim: Math.PI }));
			expect(heroOf(guest, BLUE_KNIGHT).health).toBeLessThan(full);
		}
	});

	it("is heard once for each attack and ability, and at once", () => {
		const { play, events } = startMatch();
		events.guest = [];
		const own = (from: readonly MatchEvent[]) =>
			from.filter(
				(event) =>
					(event.type === "attack-started" || event.type === "ability-used") &&
					event.heroId === RED_KNIGHT,
			);
		play(3 * FRAME, input({ buttons: press("attack") }));
		expect(own(events.guest)).toHaveLength(1);

		play(2500, input({ buttons: press("attack") }));
		play(3 * FRAME, input({ buttons: press("e") }));
		play(2000, input());
		expect(own(events.guest)).toEqual(own(events.host));
		expect(own(events.guest).length).toBeGreaterThan(3);
	});

	it("stands still for as long as the Host has it stunned", () => {
		const { host, guest, heroOf, play } = startMatch();
		// It walks away while the Host's Knight charges at it.
		const away = input({ moveX: 1 });
		const charge = input({ buttons: press("q") });
		play(300, away, () => {}, charge);
		let stunned = 0;
		const places: number[] = [];
		play(3000, away, (hero) => {
			if (hero.effects.some(({ kind }) => kind === "stun")) stunned++;
			places.push(hero.x);
		});

		const { stun } = balance.knight.charge;
		// It hears of the stun late, and then knows when it ends.
		expect(stunned * FRAME).toBeGreaterThan(200);
		expect(stunned * FRAME).toBeLessThan(stun * 1000);
		// It slides back to where it was stunned, but never jumps.
		expect(Math.abs(strides(places).least)).toBeLessThan(20);
		expect(strides(places).most).toBeLessThan(STRIDE * 2);
		play(1000, input());
		expect(heroOf(guest).x).toBeCloseTo(heroOf(host).x, 0);
	});

	it("is slower for as long as the Host has it slowed", () => {
		const { host, guest, heroOf, play } = startMatch();
		host.host?.endMatch();
		host.sit(2);
		host.host?.start();
		play(1500, input());
		// To the Mage, whose Frost then reaches it.
		play(1500, input({ moveX: -1, moveY: 1 }));
		const frost = input({ buttons: press("e") });
		play(700, input(), () => {}, frost);
		expect(heroOf(guest).effects).toContainEqual(
			expect.objectContaining({ kind: "slow", amount: balance.mage.frost.slow }),
		);

		const places: number[] = [];
		play(1000, input({ moveX: 1 }), ({ x }) => places.push(x));
		const { least, most } = strides(places.slice(3));
		const slowed = STRIDE * (1 - balance.mage.frost.slow);
		expect(least).toBeGreaterThan(slowed * 0.5);
		expect(most).toBeLessThan(slowed * 1.5);
		play(1000, input());
		expect(heroOf(guest).x).toBeCloseTo(heroOf(host).x, 0);
	});

	it("dies only when the Host says so, and is back in its base at once", () => {
		const { heroOf, guest, play } = startMatch({ seat: RED_ARCHER });
		// It walks up to the Host's Knight, who beats it.
		const beaten = input({ buttons: press("attack") });
		play(1000, input({ moveX: -1, moveY: 1 }));
		play(900, input({ moveX: -1 }));
		play(1000, input());
		const place = heroOf(guest);

		const [, spawn] = testMap.teams.red.spawns;
		if (!spawn) throw new Error("There is no place for the Archer");
		expect(Math.hypot(place.x - spawn.x, place.y - spawn.y)).toBeGreaterThan(200);
		const seen: HeroState[] = [];
		play(16_000, input(), (hero) => seen.push(hero), beaten);

		const respawned = seen.findIndex(
			(hero, index) => !hero.death && seen[index - 1]?.death,
		);
		expect(respawned).toBeGreaterThan(0);
		for (const hero of seen) expect(hero.health === 0).toBe(hero.death !== null);
		for (const { x, y } of seen.slice(0, respawned)) {
			expect(Math.hypot(x - place.x, y - place.y)).toBeLessThan(1);
		}
		for (const { x, y } of seen.slice(respawned)) {
			expect(Math.hypot(x - spawn.x, y - spawn.y)).toBeLessThan(1);
		}
	});

	it("moves evenly at any frame rate, also after a frame that took long", () => {
		for (const framesPerSecond of [45, 50, 60, 75, 144]) {
			const frame = 1000 / framesPerSecond;
			const { clock, guest, heroOf } = startMatch({ trouble: FAR });
			const steps = new StepClock();
			const walk = (ms: number) => {
				clock.advance(ms);
				for (const age of steps.advance(clock.now()).ages) {
					guest.control(input({ moveX: 1 }), age);
				}
				return heroOf(guest).x;
			};
			const walkOn = () =>
				strides(
					Array.from({ length: framesPerSecond }, () => walk(frame)),
				);
			const stride = (balance.hero.speed * frame) / 1000;
			for (let i = 0; i < 10; i++) walk(frame);
			const steady = walkOn();
			expect(steady.least).toBeGreaterThan(stride * 0.95);
			expect(steady.most).toBeLessThan(stride * 1.05);

			// The Host had to go on without the inputs of that time, which leaves some
			// pixels to correct. That is a little faster for a moment, but no jump.
			walk(90);
			const after = walkOn();
			expect(after.least).toBeGreaterThan(stride * 0.5);
			expect(after.most).toBeLessThan(stride * 1.7);
		}
	});

	it("does what the bot does while one covers for the player", () => {
		const walking: Bots = { chooseInput: () => input({ moveY: 1 }) };
		const { clock, host, guest, heroOf, play } = startMatch({ bots: walking });
		// No input for longer than the Host waits, as from a hidden tab.
		clock.advance(3500);
		const { y } = heroOf(guest);
		const places: number[] = [];
		for (let frame = 0; frame < 20; frame++) {
			clock.advance(FRAME);
			places.push(heroOf(guest).y);
		}
		expect(places.at(-1)).toBeGreaterThan(y + 20);
		expect(strides(places).least).toBeGreaterThan(0);

		// Then the player is back, with a Hero that goes on from there.
		play(700, input());
		play(500, input({ moveY: -1 }));
		play(1000, input());
		expect(heroOf(guest).y).toBeCloseTo(heroOf(host).y, 0);
	});

	it("doesn't run far from a Host who has stopped answering", () => {
		const { line, guest, heroOf, play } = startMatch();
		const { x } = heroOf(guest);
		line.stall(true);
		const places: number[] = [];
		play(2900, input({ moveX: 1 }), (hero) => places.push(hero.x));

		expect(Math.max(...places) - x).toBeLessThan(balance.hero.speed * 1.6);
		// It goes back to where the Host had it, for all that anyone knows.
		expect(places.at(-1)).toBeCloseTo(x, 0);
	});
});

describe("the Host's side of it", () => {
	it("answers with a delay of only a few steps on top of the connection's", () => {
		const { host, heroOf, play } = startMatch({ trouble: FAR });
		play(5000, input());
		const { x } = heroOf(host);
		let frames = 0;
		let moved: number | null = null;
		play(1000, input({ moveX: 1 }), () => {
			frames++;
			if (moved === null && heroOf(host).x > x) moved = frames * FRAME;
		});

		// It also draws itself 40 ms behind.
		const step = 1000 / STEPS_PER_SECOND;
		expect(moved).toBeGreaterThan(FAR.delay);
		expect(moved).toBeLessThan(FAR.delay + 40 + 4 * step);
	});
});

describe("a connection that is made worse", () => {
	const send = (trouble: Trouble) => {
		const clock = createFakeClock();
		const arrived: { events: number[]; states: number[]; at: number[] } = {
			events: [],
			states: [],
			at: [],
		};
		const silent: GuestTransport = {
			open: () => {},
			close: () => {},
			connect: () => ({
				sendEvent: (message) => arrived.events.push(message as number),
				sendState: (bytes) => {
					arrived.states.push(new Uint8Array(bytes)[0] ?? -1);
					arrived.at.push(clock.now());
				},
				backlog: 0,
				close: () => {},
			}),
		};
		const connection = withTrouble(silent, clock, trouble, createRandom(7)).connect({
			open: () => {},
			event: () => {},
			state: () => {},
			close: () => {},
			fail: () => {},
		});
		const sentAt: number[] = [];
		for (let number = 0; number < 200; number++) {
			connection.sendEvent(number);
			connection.sendState(new Uint8Array([number]).buffer);
			sentAt.push(clock.now());
			clock.advance(30);
		}
		clock.advance(2000);
		return { ...arrived, sentAt };
	};
	const inOrder = Array.from({ length: 200 }, (_, number) => number);

	it("only delays everything if nothing else is asked for", () => {
		const { events, states, at, sentAt } = send(FAR);
		expect(events).toEqual(inOrder);
		expect(states).toEqual(inOrder);
		expect(at).toEqual(sentAt.map((time) => time + 150));
	});

	it("mixes up states and inputs, but never events", () => {
		const { events, states } = send(POOR);
		expect(events).toEqual(inOrder);
		expect(states).not.toEqual(inOrder);
		expect([...states].sort((one, other) => one - other)).toEqual(inOrder);
	});

	it("is set in the link of a Room", () => {
		const read = (query: string) => troubleFrom(new URLSearchParams(query));
		expect(read("delay=150&variation=40&outOfOrder=20")).toEqual(POOR);
		expect(read("delay=150")).toEqual(FAR);
		expect(read("delay=99999")?.delay).toBe(1000);
		for (const none of ["", "delay=0", "delay=-5", "delay=soon", "time=11:50"]) {
			expect(read(none)).toBeNull();
		}
	});
});
