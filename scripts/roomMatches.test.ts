import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createFakeClock } from "../src/online/session/fakeClock.ts";
import { createFakeNetwork } from "../src/online/session/fakeNetwork.ts";
import { createGuestSession } from "../src/online/session/guestSession.ts";
import { createHostSession } from "../src/online/session/hostSession.ts";
import type { RoomSession } from "../src/online/session/room.ts";
import { balance } from "../src/sim/balance.ts";
import { createBots } from "../src/sim/bots.ts";
import type { HeroInput } from "../src/sim/state.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

// Whole matches in a Room, with real bots on the map that ships.
const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);

const TIMEOUT = 60_000;
/** Between two looks at the match, in ms. */
const FRAME = 50;

/** Notes everything that someone sees in a match, however far behind. */
const createWitness = (session: RoomSession) => {
	const minions = new Set<number>();
	const deaths = new Map<number, number>();
	const fallen = new Set<number>();
	const effects: Record<string, number> = {};
	return {
		look: () => {
			const shown = session.look();
			if (!shown) return;
			for (const { id } of shown.state.minions) minions.add(id);
			for (const { id, deaths: count } of shown.state.heroes) {
				deaths.set(id, count);
			}
			for (const { id, health } of shown.state.buildings) {
				if (health === 0) fallen.add(id);
			}
			for (const event of shown.events) {
				const isEffect =
					event.type === "ability-used" || event.type === "fireball-exploded";
				if (!isEffect) continue;
				const name = event.type === "ability-used" ? event.ability : event.type;
				effects[name] = (effects[name] ?? 0) + 1;
			}
		},
		seen: () => ({ minions, deaths, fallen, effects }),
	};
};

const openRoom = (guests: number) => {
	const clock = createFakeClock();
	const network = createFakeNetwork(clock);
	const host = createHostSession({
		transport: network.host(),
		clock,
		startTicking: clock.startTicking,
		map,
		bots: createBots(map),
		createSeed: () => 1,
		name: "",
	});
	clock.advance(1);
	const others = Array.from({ length: guests }, (_, index) => {
		const session = createGuestSession({
			transport: network.guest(30).transport,
			clock,
			name: "",
			token: `browser ${index}`,
		});
		clock.advance(200);
		return session;
	});
	return { clock, host, everyone: [host, ...others] };
};

it.each([
	["alone, against bots", 0],
	["with two friends and bots", 2],
])("a match %s goes to its end, the same for everyone", (_, guests) => {
	const { clock, host, everyone } = openRoom(guests);
	host.host?.start();
	const witnesses = everyone.map(createWitness);

	// They fight on the lane, die, and come back.
	const fight = (turn: number, isBlue: boolean): HeroInput => ({
		moveX: isBlue ? 1 : -1,
		moveY: 0,
		aim: isBlue ? 0 : Math.PI,
		buttons: { attack: true, q: turn % 40 === 0, e: turn % 40 === 20 },
	});
	const frames = ((balance.match.length + 2) * 1000) / FRAME;
	for (let frame = 0; frame < frames; frame++) {
		// The Red Knight came second.
		for (const [index, session] of everyone.entries()) {
			session.control(fight(frame, index !== 1));
		}
		clock.advance(FRAME);
		for (const { look } of witnesses) look();
	}

	const end = host.look()?.state;
	expect(end?.result).not.toBeNull();
	expect(end?.heroes).toHaveLength(6);
	const [mine, ...others] = witnesses.map(({ seen }) => seen());
	expect(mine?.minions.size).toBeGreaterThan(100);
	expect(mine?.effects).toMatchObject({
		charge: expect.any(Number),
		volley: expect.any(Number),
		frost: expect.any(Number),
		"fireball-exploded": expect.any(Number),
	});
	for (const seen of others) expect(seen).toEqual(mine);
	for (const session of everyone) {
		const state = session.look()?.state;
		expect(state?.result).toEqual(end?.result);
		expect(state?.buildings.map(({ health }) => Math.round(health))).toEqual(
			end?.buildings.map(({ health }) => Math.round(health)),
		);
		expect(state?.heroes.map(({ kills }) => kills)).toEqual(
			end?.heroes.map(({ kills }) => kills),
		);
	}

	host.host?.endMatch();
	clock.advance(100);
	for (const session of everyone) {
		expect(session.getState().phase).toBe("lobby");
	}
}, TIMEOUT);
