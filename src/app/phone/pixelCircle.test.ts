import { expect, it } from "vitest";
import { pixelCircle, pixelRing } from "./pixelCircle";

it("builds a circle from 4 px squares", () => {
	expect(pixelCircle(16)).toBe(
		"polygon(12px 0px, 12px 4px, 16px 4px, 16px 12px, 12px 12px, 12px 16px, 4px 16px, 4px 12px, 0px 12px, 0px 4px, 4px 4px, 4px 0px)",
	);
	// Also with an odd number of squares, as 44 px has.
	expect(pixelCircle(20)).toBe(
		"polygon(16px 0px, 16px 4px, 20px 4px, 20px 16px, 16px 16px, 16px 20px, 4px 20px, 4px 16px, 0px 16px, 0px 4px, 4px 4px, 4px 0px)",
	);
});

it("cuts the next smaller circle out of a ring", () => {
	const inside = pixelCircle(16)
		.replaceAll(/\d+(?=px)/g, (value) => String(Number(value) + 4))
		.slice("polygon(".length, -1);
	expect(pixelRing(24)).toMatch(/^polygon\(evenodd, /);
	expect(pixelRing(24)).toContain(inside);
});
