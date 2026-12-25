import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SOUND_FILES, SOUND_NAMES, filesOf } from "../src/game/sound/sounds.ts";
import { isRecorded, recordedSounds } from "./recordedSounds.ts";
import { SAMPLE_RATE, makeSoundFiles } from "./soundSynthesis.ts";

const folder = join(import.meta.dirname, "..", "public", "assets", "sounds");
const committed = readdirSync(folder)
	// Finder leaves these around. Git ignores them.
	.filter((name) => name !== ".DS_Store")
	.sort();
const made = makeSoundFiles();

/** The samples of a WAV file as the script writes it, from -1 to 1. */
const samplesOf = (file: Buffer) =>
	Array.from(
		{ length: (file.length - 44) / 2 },
		(_, index) => file.readInt16LE(44 + index * 2) / 0x8000,
	);

it("the files are the ones that the game plays", () => {
	expect(committed).toEqual(
		["CREDITS.csv", ...SOUND_FILES.map((file) => `${file}.wav`)].sort(),
	);
});

it("the files are small", () => {
	const sizes = committed.map((name) => readFileSync(join(folder, name)).length);
	expect(Math.max(...sizes)).toBeLessThan(60_000);
	expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(600_000);
});

const files = SOUND_NAMES.flatMap((name) =>
	filesOf(name).map((fileName) => ({ name, fileName })),
);

describe.each(files)("$fileName", ({ name, fileName }) => {
	const file = readFileSync(join(folder, `${fileName}.wav`));
	const samples = samplesOf(file);

	it.skipIf(isRecorded(name))("is what `npm run sounds` makes", () => {
		const other = made.get(`${name}.wav`);
		expect(other?.subarray(0, 44).equals(file.subarray(0, 44))).toBe(true);
		// Another kind of processor may round the last bit differently.
		const furthest = samplesOf(other ?? Buffer.alloc(44)).reduce(
			(most, sample, index) =>
				Math.max(most, Math.abs(sample - (samples[index] ?? NaN))),
			0,
		);
		expect(furthest).toBeLessThanOrEqual(2 / 0x8000);
	});

	it("is a mono WAV file with 16 bits", () => {
		expect(file.toString("latin1", 0, 4)).toBe("RIFF");
		expect(file.toString("latin1", 8, 16)).toBe("WAVEfmt ");
		expect(file.readUInt32LE(4)).toBe(file.length - 8);
		expect(file.readUInt16LE(22)).toBe(1);
		expect(file.readUInt32LE(24)).toBe(SAMPLE_RATE);
		expect(file.readUInt16LE(34)).toBe(16);
		expect(file.readUInt32LE(40)).toBe(file.length - 44);
	});

	it("is loud enough, never clips, and begins and ends in silence", () => {
		const highest = samples.reduce(
			(most, sample) => Math.max(most, Math.abs(sample)),
			0,
		);
		expect(highest).toBeGreaterThan(0.7);
		expect(highest).toBeLessThan(0.9);
		for (const sample of [...samples.slice(0, 2), ...samples.slice(-2)]) {
			expect(Math.abs(sample)).toBeLessThan(0.01);
		}
	});
});

it("every sound has its credits, and nothing else does", () => {
	const csv = readFileSync(join(folder, "CREDITS.csv"), "utf8");
	expect(csv).toBe(made.get("CREDITS.csv")?.toString());
	const [header, ...rows] = csv.trimEnd().split("\n");
	expect(header).toBe("filename,notes,authors,licenses,urls");
	const fields = rows.map((row) => row.slice(1, -1).split('","'));
	expect(fields.map(([file]) => file).sort()).toEqual(
		committed.filter((name) => name !== "CREDITS.csv"),
	);
	for (const { name, fileName } of files) {
		const [, notes, ...rest] =
			fields.find(([file]) => file === `${fileName}.wav`) ?? [];
		if (isRecorded(name)) {
			const { authors, licenses, urls } = recordedSounds[name];
			expect(rest).toEqual([authors, licenses, urls]);
			continue;
		}
		expect(notes).toMatch(/made by scripts\/make-sounds\.ts$/);
		expect(rest).toEqual([
			"Team Quest contributors",
			"MIT",
			"https://github.com/lucasmelz/team-quest",
		]);
	}
});
