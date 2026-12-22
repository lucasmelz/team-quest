import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
	characterSheets,
	facings,
} from "../src/game/characters/animations.ts";

const assets = join(import.meta.dirname, "..", "public", "assets");

/** A PNG file starts with its size, in the header chunk. */
const pngSize = (path: string) => {
	const file = readFileSync(path);
	return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
};

it.each(characterSheets.map((sheet) => [sheet.key, sheet] as const))(
	"%s has the size that its animations expect",
	(key, { columns, frameSize }) => {
		expect(pngSize(join(assets, `${key}.png`))).toEqual({
			width: columns * frameSize,
			height: facings.length * frameSize,
		});
	},
);
