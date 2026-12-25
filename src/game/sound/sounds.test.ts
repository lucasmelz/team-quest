import { expect, it } from "vitest";
import { createTurns, filesOf } from "./sounds";

it("the files of a sound take turns, whatever plays in between", () => {
	const nextFile = createTurns();
	const played = Array.from({ length: 7 }, () => {
		nextFile("bow");
		return nextFile("hero-hit");
	});
	expect(played).toEqual([
		"hero-hit-01",
		"hero-hit-02",
		"hero-hit-03",
		"hero-hit-01",
		"hero-hit-02",
		"hero-hit-03",
		"hero-hit-01",
	]);
});

it("a sound with one file has its own name", () => {
	expect(filesOf("bow")).toEqual(["bow"]);
	expect(createTurns()("bow")).toBe("bow");
});
