import type { Ability, Gear, GearSlot, HeroClass } from "../sim/state";
import { type GearList, gearListOf, itemsOf } from "./characters/gear";

/** Paths under `assets/` without the extension. Also their texture keys. */

/** 48×48 px. */
export const abilityIcons: Record<Ability, string> = {
	charge: "ui/ability/charge",
	guard: "ui/ability/guard",
	volley: "ui/ability/volley",
	roll: "ui/ability/roll",
	fireball: "ui/ability/fireball",
	frost: "ui/ability/frost",
};

/** Which part of the look stands for a whole slot. */
const SHOWN = {
	weapon: "weapon",
	armour: "armour",
	boots: "feet",
} as const satisfies Record<GearSlot, keyof GearList>;

const gearIcon = (slot: GearSlot, item: string) =>
	`ui/gear/${SHOWN[slot]}-${item}`;

/** What a Hero wears in a slot now, 32×32 px. */
export const gearIconOf = (heroClass: HeroClass, slot: GearSlot, gear: Gear) =>
	gearIcon(slot, gearListOf(heroClass, gear)[SHOWN[slot]]);

/** Every icon that a match may need, for loading. */
export const allIcons: readonly string[] = [
	...Object.values(abilityIcons),
	// Classes share some items.
	...new Set(
		(["knight", "archer", "mage"] as const).flatMap((heroClass) =>
			(["weapon", "armour", "boots"] as const).flatMap((slot) =>
				itemsOf(heroClass, SHOWN[slot]).map((item) => gearIcon(slot, item)),
			),
		),
	),
];
