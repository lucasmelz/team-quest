import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GEAR_SLOTS } from "../src/sim/gear.ts";
import type { HeroClass } from "../src/sim/state.ts";
import { TIERS, gearListOf } from "../src/game/characters/gear.ts";
import { abilityIcons, allIcons, gearIconOf } from "../src/game/icons.ts";

const assets = join(import.meta.dirname, "../public/assets");

/** The width and height that a PNG file starts with. */
const sizeOf = (key: string) => {
	const file = readFileSync(join(assets, `${key}.png`));
	return [file.readUInt32BE(16), file.readUInt32BE(20)];
};

describe("icons", () => {
	it("are there for every ability", () => {
		for (const key of Object.values(abilityIcons)) {
			expect(sizeOf(key), key).toEqual([48, 48]);
			expect(allIcons).toContain(key);
		}
	});

	it.each<HeroClass>(["knight", "archer", "mage"])(
		"are there for everything that a %s can buy",
		(heroClass) => {
			for (const slot of GEAR_SLOTS) {
				const icons = TIERS.map((tier) =>
					gearIconOf(heroClass, slot, {
						weapon: 0,
						armour: 0,
						boots: 0,
						[slot]: tier,
					}),
				);
				for (const key of icons) {
					expect(sizeOf(key), key).toEqual([32, 32]);
					expect(allIcons).toContain(key);
				}
				// Each tier looks different.
				expect(new Set(icons).size).toBe(TIERS.length);
			}
		},
	);

	it("show the item that the Hero wears", () => {
		const gear = { weapon: 3, armour: 1, boots: 2 } as const;
		const list = gearListOf("archer", gear);
		expect(gearIconOf("archer", "weapon", gear)).toBe(
			`ui/gear/weapon-${list.weapon}`,
		);
		expect(gearIconOf("archer", "armour", gear)).toBe(
			`ui/gear/armour-${list.armour}`,
		);
		expect(gearIconOf("archer", "boots", gear)).toBe(`ui/gear/feet-${list.feet}`);
	});
});
