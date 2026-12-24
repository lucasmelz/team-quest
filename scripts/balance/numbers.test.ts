import { describe, expect, it } from "vitest";
import { differences, useNumbers } from "./numbers.ts";

const numbers = () => ({
	knight: { health: 700, charge: { stun: 1 } },
	prices: [250, 500],
});

describe("useNumbers", () => {
	it("puts saved numbers in the place of today's", () => {
		const current = numbers();
		const { knight } = current;
		const saved = { knight: { health: 650, charge: { stun: 2 } }, prices: [1, 2] };

		useNumbers(saved, current);

		expect(current).toEqual(saved);
		// Whoever already has a part of them sees the new numbers too.
		expect(knight.charge.stun).toBe(2);
	});

	it.each([
		["lack one", { knight: { health: 1, charge: {} }, prices: [1, 2] }, "knight.charge.stun"],
		["have one too many", { ...numbers(), mage: { health: 1 } }, "mage.health"],
		["have a longer list", { ...numbers(), prices: [1, 2, 3] }, "prices.2"],
	])("refuses numbers that %s, and changes nothing", (_, saved, place) => {
		const current = numbers();

		expect(() => useNumbers(saved, current)).toThrow(place);
		expect(current).toEqual(numbers());
	});
});

describe("differences", () => {
	it("names every number that changed", () => {
		const after = { ...numbers(), prices: [250, 450] };

		expect(differences(numbers(), after)).toEqual(["prices.1: 500 → 450"]);
		expect(differences(numbers(), numbers())).toEqual([]);
	});
});
