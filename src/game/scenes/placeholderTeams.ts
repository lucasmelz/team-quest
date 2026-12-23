import type * as Phaser from "phaser";
import type { MatchMap } from "../../sim/simulation";
import { teamColors } from "../match/teamColors";

/**
 * Temporary: bases and spawns for the empty map, which has none of its own.
 * Delete this file once the map brings them.
 */
export const placeholderTeams: MatchMap["teams"] = {
	blue: {
		base: { x: 160, y: 192, width: 224, height: 288 },
		spawns: [
			{ x: 256, y: 304 },
			{ x: 256, y: 224 },
			{ x: 256, y: 384 },
		],
	},
	red: {
		base: { x: 1024, y: 192, width: 224, height: 288 },
		spawns: [
			{ x: 1152, y: 304 },
			{ x: 1152, y: 224 },
			{ x: 1152, y: 384 },
		],
	},
};

/** Marks the bases on the ground, where the map shows nothing. */
export const drawPlaceholderBases = (scene: Phaser.Scene) => {
	for (const team of ["blue", "red"] as const) {
		const { x, y, width, height } = placeholderTeams[team].base;
		scene.add
			.rectangle(x, y, width, height, teamColors[team], 0.2)
			.setOrigin(0)
			.setStrokeStyle(2, teamColors[team], 0.6);
	}
};
