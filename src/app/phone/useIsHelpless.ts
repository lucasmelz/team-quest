import type { Watched } from "../../game/Watched";
import { isHelpless } from "../../game/isHelpless";
import type { MatchFrame } from "../../game/phoneLink";
import { useWatched } from "./useWatched";

/** Whether the player's Hero is stunned or dead now. */
export const useIsHelpless = (frame: Watched<MatchFrame | null>) =>
	useWatched(frame, (shown) => shown !== null && isHelpless(shown.hero));
