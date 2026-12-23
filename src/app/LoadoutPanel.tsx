import type { MouseEvent } from "react";
import { classNames } from "./names";
import { type GearSlot, type Loadout, gearOptions } from "../game/characters/gear";

const CLASSES = ["knight", "archer", "mage"] as const;

const SLOTS: readonly (readonly [GearSlot, string])[] = [
	["armour", "Armour"],
	["helmet", "Helmet"],
	["legs", "Legs"],
	["feet", "Feet"],
	["weapon", "Weapon"],
	["shield", "Shield"],
];

/** A clicked button would otherwise take the focus, and Space with it. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

type LoadoutPanelProps = {
	loadout: Loadout;
	onClassChange: (heroClass: Loadout["heroClass"]) => void;
	/** Swaps the item in one slot for the next one. */
	onNextItem: (slot: GearSlot) => void;
};

/** Chooses the player's class and gear while they play. */
export const LoadoutPanel = ({
	loadout,
	onClassChange,
	onNextItem,
}: LoadoutPanelProps) => (
	<div className="loadout" onMouseDown={keepFocus}>
		{CLASSES.map((heroClass) => (
			<button
				key={heroClass}
				type="button"
				aria-pressed={heroClass === loadout.heroClass}
				onClick={() => onClassChange(heroClass)}
			>
				{classNames[heroClass]}
			</button>
		))}
		{SLOTS.filter(
			([slot]) => gearOptions[loadout.heroClass][slot].length > 1,
		).map(([slot, name]) => (
			<button
				key={slot}
				type="button"
				onClick={() => onNextItem(slot)}
			>
				{name}: {loadout.gear[slot]?.replace("-", " ")}
			</button>
		))}
	</div>
);
