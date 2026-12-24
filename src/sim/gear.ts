import { balance } from "./balance";
import { isInBase } from "./combat";
import type { Gear, GearSlot, HeroState, Tier } from "./state";
import type { Rect } from "./tileGrid";

export const GEAR_SLOTS = [
	"weapon",
	"armour",
	"boots",
] as const satisfies readonly GearSlot[];

/** What every Hero starts a match with. */
export const FIRST_GEAR: Gear = { weapon: 0, armour: 0, boots: 0 };

/** The next tier of each one, or null after the last. */
const NEXT_TIER = [1, 2, 3, null] as const satisfies readonly (Tier | null)[];

type Geared = Pick<HeroState, "gear">;

/** What the next tier of a slot costs, or null if there is none. */
export const nextPrice = ({ gear }: Geared, slot: GearSlot): number | null => {
	const prices: readonly number[] = balance.gear.prices;
	return prices[gear[slot]] ?? null;
};

export const maxHealth = ({
	heroClass,
	gear,
}: Pick<HeroState, "heroClass" | "gear">) =>
	Math.round(
		balance[heroClass].health * (1 + balance.gear.armour.health * gear.armour),
	);

/** Multiplies the damage of a Hero's attacks and abilities. */
export const weaponFactor = ({ gear }: Geared) =>
	1 + balance.gear.weapon.damage * gear.weapon;

/** Multiplies a Hero's walking speed. Dashes are as fast as ever. */
export const bootsFactor = ({ gear }: Geared) =>
	1 + balance.gear.boots.speed * gear.boots;

/** Why a Hero can't buy the next tier of a slot. */
export type BuyProblem = "dead" | "complete" | "away" | "gold";

/** What keeps a Hero from buying in one slot now, or null if nothing does. */
export const buyProblem = (
	hero: Pick<HeroState, "death" | "gear" | "gold" | "x" | "y">,
	slot: GearSlot,
	base: Rect,
): BuyProblem | null => {
	const price = nextPrice(hero, slot);
	if (hero.death) return "dead";
	if (price === null) return "complete";
	if (!isInBase(hero, base)) return "away";
	return hero.gold < price ? "gold" : null;
};

/** The Hero with the next tier of a slot, or null if it can't buy that. */
export const buyGear = (
	hero: HeroState,
	slot: GearSlot,
	base: Rect,
): HeroState | null => {
	const price = nextPrice(hero, slot);
	const tier = NEXT_TIER[hero.gear[slot]];
	if (price === null || tier === null || buyProblem(hero, slot, base)) {
		return null;
	}
	const bought = {
		...hero,
		gold: hero.gold - price,
		gear: { ...hero.gear, [slot]: tier },
	};
	// Better armour comes with the health that it adds.
	const health = hero.health + maxHealth(bought) - maxHealth(hero);
	return { ...bought, health };
};
