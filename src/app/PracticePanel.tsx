import type { MouseEvent } from "react";
import type { Difficulty } from "../sim/bots";
import type { HeroClass } from "../sim/state";
import { DIFFICULTIES, classNames, difficultyNames } from "./names";

const CLASSES = ["knight", "archer", "mage"] as const;

/** A clicked button would otherwise take the focus, and Space with it. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

type PracticePanelProps = {
	heroClass: HeroClass;
	difficulty: Difficulty;
	onDifficultyChange: (difficulty: Difficulty) => void;
	onClassChange: (heroClass: HeroClass) => void;
};

/** Chooses the bots' level and the player's class. Either starts a new match. */
export const PracticePanel = ({
	heroClass: chosen,
	difficulty,
	onDifficultyChange,
	onClassChange,
}: PracticePanelProps) => (
	<div className="practice-panel" onMouseDown={keepFocus}>
		{DIFFICULTIES.map((level) => (
			<button
				key={level}
				type="button"
				className="small-button"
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
				className="small-button"
				aria-pressed={heroClass === chosen}
				onClick={() => onClassChange(heroClass)}
			>
				{classNames[heroClass]}
			</button>
		))}
	</div>
);
