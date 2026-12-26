import type { HeroState, MatchState } from "../sim/state";
import type { LaneMap, TiledMap } from "../sim/tiledMap";
import { ShownForMoment, Watched } from "./Watched";
import { TouchInput } from "./input/TouchInput";
import { PROBLEM_MS } from "./match/gearTexts";

/** What is on the screen in one frame of a match. */
export type MatchFrame = {
	state: MatchState;
	/** The player's own Hero. */
	hero: HeroState;
	/** Whether a bot plays that Hero now, because the player is away. */
	isCovered: boolean;
	/** The same in every frame. */
	map: LaneMap;
	tiled: TiledMap;
};

/** Why a tap bought nothing, such as "You need 280 more gold". */
export type GearProblem = {
	what: string;
	/** A smaller line below it, such as "for the next boots". */
	more?: string;
};

/**
 * Connects a match with the page around it on a phone, where the controls and
 * the HUD belong to the page. A match without one is played with a keyboard and
 * mouse. Neither React nor Phaser is needed for it.
 */
export type PhoneLink = {
	/** From the page to the match. */
	touch: TouchInput;
	/** From the match to the page, before every frame. Nothing until the first. */
	frame: Watched<MatchFrame | null>;
	/** From the gear buttons to the place for messages. */
	gearProblem: ShownForMoment<GearProblem>;
};

export const createPhoneLink = (): PhoneLink => ({
	touch: new TouchInput(),
	frame: new Watched<MatchFrame | null>(null),
	gearProblem: new ShownForMoment<GearProblem>(PROBLEM_MS),
});
