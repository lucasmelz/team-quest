import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
	type PlayingSound,
	chooseSounds,
	soundsOf,
} from "../src/game/sound/chooseSounds.ts";
import { isSentToGuests } from "../src/online/session/protocol.ts";
import { decodeState, encodeState } from "../src/online/session/stateCodec.ts";
import { createBotMatches } from "../src/sim/botMatch.ts";
import { STEPS_PER_SECOND } from "../src/sim/simulation.ts";
import type { MatchState } from "../src/sim/state.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

// Whole matches between six bots, on the map that ships.
const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);
const matches = createBotMatches(map);
const levels = { blue: "difficult", red: "difficult" } as const;

const TIMEOUT = 60_000;
const PLAYER = 1;

it("a match has enough to hear, but never too much at once", () => {
	const started = new Map<string, number>();
	let playing: PlayingSound[] = [];
	let most = 0;
	/** How many sounds started in each second. */
	const perSecond: number[] = [];
	matches.play({
		seed: 1,
		levels,
		onStep: ({ before, after: state, events }) => {
			const now = state.step / STEPS_PER_SECOND;
			const sounds = soundsOf(events, { before, state, playerId: PLAYER });
			for (const { name, rank } of chooseSounds(sounds, playing, now)) {
				started.set(name, (started.get(name) ?? 0) + 1);
				playing.push({ name, rank, start: now, end: now + 0.5 });
				const second = Math.floor(now);
				perSecond[second] = (perSecond[second] ?? 0) + 1;
			}
			playing = playing.filter(({ end }) => end > now);
			most = Math.max(most, playing.length);
		},
	});

	for (const name of ["swing", "bow", "bolt", "volley", "roll", "purchase"]) {
		expect(started.get(name), name).toBeGreaterThan(0);
	}
	expect(most).toBeGreaterThan(3);
	expect(most).toBeLessThanOrEqual(14);
	expect(perSecond.reduce((top, count) => Math.max(top, count), 0)).toBeLessThan(30);
}, TIMEOUT);

it("Guests hear the same as the Host, for little data", () => {
	/** The last state as a Guest has it. */
	let received: MatchState | null = null;
	/** How many bytes of events a Guest gets in each second. */
	const bytes: number[] = [];
	let steps = 0;
	matches.play({
		seed: 2,
		levels,
		onStep: ({ before, after, events }) => {
			steps++;
			const sent = events.filter(isSentToGuests);
			const state = decodeState(1, encodeState(1, after));
			if (!state) throw new Error("The state can't be read");
			const namesOf = (sounds: ReturnType<typeof soundsOf>) =>
				sounds.map(({ name, rank }) => `${name} ${rank}`);

			const atHost = soundsOf(events, { before, state: after, playerId: PLAYER });
			const atGuest = soundsOf(sent, {
				before: received ?? before,
				state,
				playerId: PLAYER,
			});
			expect(namesOf(atGuest)).toEqual(namesOf(atHost));
			received = state;

			const second = Math.floor(after.step / STEPS_PER_SECOND);
			const size = sent.length > 0 ? JSON.stringify(sent).length + 50 : 0;
			bytes[second] = (bytes[second] ?? 0) + size;
		},
	});

	const all = bytes.reduce((sum, each) => sum + each, 0);
	// States take up to 22,000 bytes a second.
	expect(all / (steps / STEPS_PER_SECOND)).toBeLessThan(1500);
	expect(bytes.reduce((top, each) => Math.max(top, each), 0)).toBeLessThan(5000);
}, TIMEOUT);
