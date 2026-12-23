import { expect, it } from "vitest";

const sources = import.meta.glob<string>(["./**/*.ts", "!./**/*.test.ts"], {
	query: "?raw",
	import: "default",
	eager: true,
});

const importsOf = (source: string) =>
	Array.from(
		source.matchAll(/\b(?:from|import)\s*\(?\s*["'`]([^"'`]+)["'`]/g),
		(match) => match[1] ?? "",
	);

it("the simulation imports nothing from outside its own folder", () => {
	// So never Phaser, React or PeerJS, nor a file of ours that imports them.
	const offenders = Object.entries(sources).flatMap(([file, source]) =>
		importsOf(source)
			.filter((path) => !path.startsWith("./") || path.includes(".."))
			.map((path) => `${file}: ${path}`),
	);

	expect(Object.keys(sources)).toContain("./simulation.ts");
	expect(offenders).toEqual([]);
});

it("the simulation gets time and randomness only from its state", () => {
	const offenders = Object.entries(sources).flatMap(([file, source]) =>
		Array.from(
			source.matchAll(/\b(?:Math\.random|Date|performance|crypto)\b/g),
			(match) => `${file}: ${match[0]}`,
		),
	);

	expect(offenders).toEqual([]);
});
