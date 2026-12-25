import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LICENSE_TEXTS, parseCredits } from "../src/app/credits/credits.ts";
import { fontCredits } from "../src/app/credits/fonts.ts";
import { SCENERY_FILES } from "../src/app/scenery.ts";
import { allBuildingArt } from "../src/game/buildings/buildingArt.ts";
import { characterSheets } from "../src/game/characters/animations.ts";
import { allIcons } from "../src/game/icons.ts";
import { minionSheets } from "../src/game/minions/minionSheets.ts";
import {
	BACKGROUND_FILE,
	IMAGE_FILES,
	MAP_FILE,
} from "../src/game/scenes/matchFiles.ts";
import { SOUND_FILES, soundKey } from "../src/game/sound/sounds.ts";
import type { TiledMap } from "../src/sim/tiledMap.ts";
import { listSiteFiles } from "./sitePaths.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const isCreditsTable = (path: string) => path.endsWith("/CREDITS.csv");

/** Everything in public/ gets into the build as it is. */
const shipped = listSiteFiles(join(root, "public")).filter(
	// Finder leaves these around. Git ignores them, so they are never deployed.
	(path) => !path.endsWith(".DS_Store"),
);

const credits = shipped
	.filter(isCreditsTable)
	.flatMap((path) =>
		parseCredits(path.replace("/CREDITS.csv", ""), read(`public/${path}`)),
	);
const credited = new Set(credits.map(({ path }) => path));

/** Texts that came with the art, which the credits link to. */
const creditTexts = new Set(
	credits.flatMap(({ urls }) => urls.filter((url) => !url.includes("://"))),
);

const map = JSON.parse(read(`public/assets/${MAP_FILE}`)) as TiledMap;

/** What the game loads, from the lists that it loads them by. */
const usedFiles = new Set([
	...Array.from(read("index.html").matchAll(/href="([^"]+)"/g), ([, path]) =>
		String(path),
	),
	...[
		BACKGROUND_FILE,
		MAP_FILE,
		...Object.values(IMAGE_FILES),
		...Object.values(SCENERY_FILES),
		...allIcons.map((key) => `${key}.png`),
		...map.tilesets.map(({ image }) => image),
		...[...characterSheets, ...minionSheets, ...allBuildingArt].map(
			({ key }) => `${key}.png`,
		),
		...SOUND_FILES.map((file) => `${soundKey(file)}.wav`),
	].map((path) => `assets/${path}`),
]);

/** The shipped files that are the game's own, and not there for the credits. */
const gameFiles = shipped.filter(
	(path) => !isCreditsTable(path) && !creditTexts.has(path),
);

describe("shipped files", () => {
	it("each have an entry in a CREDITS.csv", () => {
		expect(gameFiles.filter((path) => !credited.has(path))).toEqual([]);
	});

	it("are all used by the game or needed for the credits", () => {
		expect(gameFiles.filter((path) => !usedFiles.has(path))).toEqual([]);
	});

	it("include everything that the game loads", () => {
		expect([...usedFiles].filter((path) => !shipped.includes(path))).toEqual([]);
	});
});

describe("credits", () => {
	it("name only files that are there, and each one once", () => {
		const paths = credits.map(({ path }) => path);
		expect(paths.filter((path) => !shipped.includes(path))).toEqual([]);
		expect(paths.filter((path, i) => paths.indexOf(path) !== i)).toEqual([]);
		expect([...creditTexts].filter((path) => !shipped.includes(path))).toEqual(
			[],
		);
	});

	it("say who made each file, under which licence, and where it is from", () => {
		const incomplete = credits.filter(
			({ authors, licenses, urls }) =>
				authors.length === 0 || licenses.length === 0 || urls.length === 0,
		);
		expect(incomplete.map(({ path }) => path)).toEqual([]);
	});

	it("name every font that the page loads", () => {
		const packages = Array.from(
			read("src/main.tsx").matchAll(/@fontsource\/([^/"]+)/g),
			([, name]) => name,
		);
		expect(
			fontCredits.map(({ path }) =>
				path.replace("fonts/", "").toLowerCase().replaceAll(" ", "-"),
			).sort(),
		).toEqual([...new Set(packages)].sort());
	});

	it("name only licences that the page can link to", () => {
		const licenses = new Set(
			[...credits, ...fontCredits].flatMap((credit) => credit.licenses),
		);
		expect([...licenses].filter((name) => !LICENSE_TEXTS.has(name))).toEqual([]);
	});
});
