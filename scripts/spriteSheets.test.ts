import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { allBuildingArt } from "../src/game/buildings/buildingArt.ts";
import { characterSheets } from "../src/game/characters/animations.ts";
import { minionSheets } from "../src/game/minions/minionSheets.ts";

const assets = join(import.meta.dirname, "..", "public", "assets");

/** A PNG file starts with its size, in the header chunk. */
const pngSize = (path: string) => {
	const file = readFileSync(path);
	return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
};

it.each(characterSheets.map((sheet) => [sheet.key, sheet] as const))(
	"%s has the size that its animations expect",
	(key, { columns, rows, frameSize }) => {
		expect(pngSize(join(assets, `${key}.png`))).toEqual({
			width: columns * frameSize,
			height: rows * frameSize,
		});
	},
);

it.each(minionSheets.map((sheet) => [sheet.key, sheet] as const))(
	"%s has the size that its frames expect",
	(key, { columns, rows, frameWidth, frameHeight }) => {
		expect(pngSize(join(assets, `${key}.png`))).toEqual({
			width: columns * frameWidth,
			height: rows * frameHeight,
		});
	},
);

it.each(allBuildingArt.map((art) => [art.key, art] as const))(
	"%s is as tall as its health bar expects, and wider than its ground",
	(key, { height }) => {
		expect(pngSize(join(assets, `${key}.png`))).toEqual({ width: 112, height });
	},
);
