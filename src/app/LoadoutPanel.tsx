import type { MouseEvent } from "react";
import type { Difficulty } from "../sim/bots";
import { classNames, difficultyNames } from "./names";
import { type GearSlot, type Loadout, gearOptions } from "../game/characters/gear";

const CLASSES = ["knight", "archer", "mage"] as const;

const DIFFICULTIES = ["easy", "normal"] as const;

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
	difficulty: Difficulty;
	onDifficultyChange: (difficulty: Difficulty) => void;
	onClassChange: (heroClass: Loadout["heroClass"]) => void;
	/** Swaps the item in one slot for the next one. */
	onNextItem: (slot: GearSlot) => void;
};

/** Chooses the bots' level, and the player's class and gear, while they play. */
export const LoadoutPanel = ({
	loadout,
	difficulty,
	onDifficultyChange,
	onClassChange,
	onNextItem,
}: LoadoutPanelProps) => (
	<div className="loadout" onMouseDown={keepFocus}>
		{DIFFICULTIES.map((level) => (
			<button
				key={level}
				type="button"
				aria-pressed={level === difficulty}
				onClick={() => onDifficultyChange(level)}
			>
				{difficultyNames[level]} bots
			</button>
		))}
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
