import type { HeroInput, HeroState, MatchState } from "../../sim/state";

/** What a player plays with: a keyboard and mouse, or a touch screen. */
export type HeroControls = {
	/** The input for one step. `hero` and `state` are what is on the screen. */
	read: (hero: HeroState, state: MatchState) => HeroInput;
};
