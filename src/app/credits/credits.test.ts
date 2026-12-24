import { describe, expect, it } from "vitest";
import { groupCredits, linkOf, parseCredits } from "./credits";

const HEADER = "filename,notes,authors,licenses,urls\n";
const HAIR = "https://opengameart.org/content/lpc-hair";

describe("parseCredits", () => {
	it("reads quoted fields, with several values in one", () => {
		const csv = `${HEADER}"cape/blue/walk.png","The ""long"" one, cut","Ann,Bob (bo)","CC0, GPL 3.0","${HAIR},notes.txt"\n`;
		expect(parseCredits("assets/lpc", csv)).toEqual([
			{
				path: "assets/lpc/cape/blue/walk.png",
				folder: "assets/lpc",
				notes: 'The "long" one, cut',
				authors: ["Ann", "Bob (bo)"],
				licenses: ["CC0", "GPL 3.0"],
				urls: [HAIR, "assets/lpc/notes.txt"],
			},
		]);
	});

	it("finds files outside the folder of the CSV", () => {
		const [credit] = parseCredits(
			"assets",
			`${HEADER}"../favicon.png","","Ann","MIT","${HAIR}"`,
		);
		expect(credit?.path).toBe("favicon.png");
	});

	it("refuses another header, a missing field and a broken quote", () => {
		expect(() => parseCredits("assets", "file,author\n")).toThrow("start with");
		expect(() => parseCredits("assets", `${HEADER}"a.png","","Ann"`)).toThrow(
			"Broken row",
		);
		expect(() => parseCredits("assets", `${HEADER}"a.png,"","Ann"`)).toThrow(
			"Broken CSV",
		);
	});
});

describe("groupCredits", () => {
	const credit = (folder: string, name: string, author: string, notes = "") => ({
		path: `${folder}/${name}`,
		folder,
		notes,
		authors: [author],
		licenses: ["CC0"],
		urls: [HAIR],
	});

	it("puts files with the same credits together, by folder", () => {
		const sections = groupCredits([
			credit("assets", "map.json", "Cy"),
			credit("assets/lpc", "cape/red/walk.png", "Ann", "Red."),
			credit("assets/lpc", "cape/blue/walk.png", "Ann", "Blue."),
			credit("assets/lpc", "cape/blue/hurt.png", "Ann", "Blue."),
			credit("assets/lpc", "tiles/grass.png", "Ann", "Green."),
			credit("assets/lpc", "tiles/floor.png", "Bob"),
			credit("assets/sounds", "hit.wav", "Cy"),
		]);
		expect(
			sections.map(({ title, groups }) => [
				title,
				groups.map((group) => [group.title, group.fileCount]),
			]),
		).toEqual([
			[
				"Characters, minions and buildings",
				[
					["cape: red, blue; grass.png", 4],
					["floor.png", 1],
				],
			],
			["Sounds", [["hit.wav", 1]]],
			["Everything else", [["map.json", 1]]],
		]);
		expect(sections[0]?.groups[0]?.files.get("Blue.")).toEqual([
			"assets/lpc/cape/blue/walk.png",
			"assets/lpc/cape/blue/hurt.png",
		]);
	});
});

it("counts files with many names instead of naming them all", () => {
	const sounds = (count: number) =>
		Array.from({ length: count }, (_, index) => ({
			path: `assets/sounds/${index}.wav`,
			folder: "assets/sounds",
			notes: "",
			authors: ["Cy"],
			licenses: ["MIT"],
			urls: [HAIR],
		}));
	const titleOf = (count: number) => groupCredits(sounds(count))[0]?.groups[0]?.title;
	expect(titleOf(3)).toBe("0.wav; 1.wav; 2.wav");
	expect(titleOf(21)).toBe("21 files");
});

it("names links by their page and site, and files by their name", () => {
	expect(linkOf(HAIR)).toEqual({
		href: HAIR,
		name: "lpc hair (opengameart.org)",
	});
	expect(linkOf("https://github.com/")).toEqual({
		href: "https://github.com/",
		name: "github.com",
	});
	expect(linkOf("assets/LPC Base Assets/CREDITS.TXT")).toEqual({
		href: "assets/LPC%20Base%20Assets/CREDITS.TXT",
		name: "CREDITS.TXT (kept with the files)",
	});
});
