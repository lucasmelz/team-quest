import type { HeroClass } from "../../sim/state";

const clothes = {
	armour: ["chainmail", "plate", "bronze", "legion", "gold"],
	helmet: ["chainmail", "morion", "plate", "bronze", "legion", "gold"],
	legs: ["plate", "bronze", "gold", "shorts"],
	feet: ["plate", "boot", "bronze", "gold", "gold-sandals"],
} as const;
const meleeWeapons = ["mace", "saber", "sword", "rapier"] as const;
const shields = ["crusader", "gold", "spartan", "wooden"] as const;

/** The Mage's robe is in two parts, so that the legs can walk alone. */
const mageClothes = {
	armour: ["brown-robe"],
	helmet: ["brown-hat"],
	legs: ["brown-robe"],
	feet: ["brown-boots"],
} as const;

type ClothesSlot = keyof typeof clothes;
type Clothes<Slot extends ClothesSlot> =
	| (typeof clothes)[Slot][number]
	| (typeof mageClothes)[Slot][number];

/** What a character wears and carries, by the names of the art folders. */
export type GearList = Readonly<{
	armour: Clothes<"armour">;
	helmet: Clothes<"helmet">;
	legs: Clothes<"legs">;
	feet: Clothes<"feet">;
	weapon: (typeof meleeWeapons)[number] | "bow" | "staff";
	shield: (typeof shields)[number] | null;
}>;
export type GearSlot = keyof GearList;

/** A Hero to play as: the class sets the rules, the gear only the look. */
export type Loadout = { heroClass: HeroClass; gear: GearList };

/** Every item each class can use. */
export const gearOptions: Record<
	HeroClass,
	{ [Slot in GearSlot]: readonly NonNullable<GearList[Slot]>[] }
> = {
	knight: { ...clothes, weapon: meleeWeapons, shield: shields },
	archer: { ...clothes, weapon: ["bow"], shield: [] },
	mage: { ...mageClothes, weapon: ["staff"], shield: [] },
};

export const defaultGear: Record<HeroClass, GearList> = {
	knight: {
		armour: "chainmail",
		helmet: "chainmail",
		legs: "plate",
		feet: "plate",
		weapon: "mace",
		shield: "crusader",
	},
	archer: {
		armour: "chainmail",
		helmet: "morion",
		legs: "plate",
		feet: "gold-sandals",
		weapon: "bow",
		shield: null,
	},
	mage: {
		armour: "brown-robe",
		helmet: "brown-hat",
		legs: "brown-robe",
		feet: "brown-boots",
		weapon: "staff",
		shield: null,
	},
};

/** The same gear with the next item in one slot, starting over after the last. */
export const withNextItem = (
	{ heroClass, gear }: Loadout,
	slot: GearSlot,
): GearList => {
	const items: readonly string[] = gearOptions[heroClass][slot];
	const next = items[(items.indexOf(gear[slot] ?? "") + 1) % items.length];
	return next === undefined ? gear : { ...gear, [slot]: next };
};
