import type { Difficulty } from "../../sim/bots";
import type { HeroClass } from "../../sim/state";
import type { EndedMatch, LoadingOptions } from "./MatchScene";

/** Whose Heroes the player can choose from. Bots play all the others. */
export const PLAYER_TEAM = "blue";

export type PracticeOptions = LoadingOptions & {
	/** Asked before every frame. Another class starts a new match. */
	getHeroClass: () => HeroClass;
	/** The level of all bots. A new one starts a new match. */
	getDifficulty: () => Difficulty;
	/** Told when a match has ended, and with nothing when a new one starts. */
	onEnded: (match: EndedMatch | null) => void;
	/** Every match starts at this step, to try out its end without the wait. */
	startStep: number;
	/** What the player has at the start, to try out gear without the wait. */
	startGold: number;
};
