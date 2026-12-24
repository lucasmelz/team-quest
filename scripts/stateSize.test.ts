import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { STATE_BYTES } from "../src/online/config.ts";
import { encodeState } from "../src/online/session/stateCodec.ts";
import { createBotMatches } from "../src/sim/botMatch.ts";
import { type TiledMap, laneMapFromTiled } from "../src/sim/tiledMap.ts";

const file = join(import.meta.dirname, "../public/assets/lane-map.json");
const map = laneMapFromTiled(JSON.parse(readFileSync(file, "utf8")) as TiledMap);

it("every state of a whole match is small enough to send", () => {
	const matches = createBotMatches(map);
	let largest = 0;
	for (const seed of [1, 2, 3]) {
		matches.play({
			seed,
			levels: { blue: "normal", red: "normal" },
			onStep: ({ after }) => {
				largest = Math.max(largest, encodeState(1, after).byteLength);
			},
		});
	}

	expect(largest).toBeGreaterThan(0);
	expect(largest).toBeLessThanOrEqual(STATE_BYTES);
});
