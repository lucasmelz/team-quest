import type { Gear, HeroClass, Tier } from "../../sim/state";

/** What a character wears and carries, by the names of the art folders. */
export type GearList = Readonly<{
	armour: string;
	helmet: string;
	legs: string;
	feet: string;
	weapon: string;
	shield: string | null;
}>;

/** One item for each tier, from 0 to 3. */
type ByTier<Item> = readonly [Item, Item, Item, Item];

/** What changes with the tier of each slot. No item is blue or red. */
const looks: Record<
	HeroClass,
	{
		weapon: ByTier<string>;
		armour: ByTier<Pick<GearList, "armour" | "helmet" | "legs" | "shield">>;
		boots: ByTier<string>;
	}
> = {
	knight: {
		weapon: ["mace", "saber", "sword", "rapier"],
		armour: [
			{
				armour: "chainmail",
				helmet: "chainmail",
				legs: "brown-pants",
				shield: "leather",
			},
			{
				armour: "bronze",
				helmet: "bronze",
				legs: "bronze",
				shield: "spartan",
			},
			{ armour: "plate", helmet: "plate", legs: "plate", shield: "steel" },
			{ armour: "gold", helmet: "gold", legs: "gold", shield: "gold" },
		],
		boots: ["brown", "bronze", "plate", "gold"],
	},
	archer: {
		weapon: ["normal-bow", "recurve-bow", "great-bow", "gold-great-bow"],
		armour: [
			{
				armour: "leather",
				helmet: "brown-hood",
				legs: "brown-pants",
				shield: null,
			},
			{
				armour: "dark-leather",
				helmet: "dark-hood",
				legs: "dark-pants",
				shield: null,
			},
			{
				armour: "chainmail",
				helmet: "chainmail",
				legs: "gray-pants",
				shield: null,
			},
			{ armour: "legion", helmet: "legion", legs: "plate", shield: null },
		],
		boots: ["brown", "dark", "bronze", "gold"],
	},
	mage: {
		weapon: ["staff", "silver-staff", "emerald-staff", "gold-staff"],
		// The robe is in two parts, so that the legs can walk alone.
		armour: [
			{
				armour: "brown-robe",
				helmet: "brown-hat",
				legs: "brown-robe",
				shield: null,
			},
			{
				armour: "green-robe",
				helmet: "green-hat",
				legs: "green-robe",
				shield: null,
			},
			{
				armour: "purple-robe",
				helmet: "purple-hat",
				legs: "purple-robe",
				shield: null,
			},
			{
				armour: "white-robe",
				helmet: "white-hat",
				legs: "white-robe",
				shield: null,
			},
		],
		boots: ["brown-boots", "dark-boots", "purple-boots", "gold-boots"],
	},
};

/** What a Hero with some gear looks like. */
export const gearListOf = (heroClass: HeroClass, gear: Gear): GearList => {
	const { weapon, armour, boots } = looks[heroClass];
	return {
		...armour[gear.armour],
		weapon: weapon[gear.weapon],
		feet: boots[gear.boots],
	};
};

export const TIERS: readonly Tier[] = [0, 1, 2, 3];

/** Every item that a class can have in one place. */
export const itemsOf = (
	heroClass: HeroClass,
	layer: keyof GearList,
): readonly string[] =>
	TIERS.flatMap(
		(tier) =>
			gearListOf(heroClass, { weapon: tier, armour: tier, boots: tier })[
				layer
			] ?? [],
	);
