import type { Watched } from "../../game/Watched";
import { coveredText, whyHelpless } from "../../game/match/heroTexts";
import type { GearProblem, MatchFrame } from "../../game/phoneLink";
import { PixelIcon, type PixelIconName } from "../icons";
import { useWatched } from "./useWatched";

type Message = { icon?: PixelIconName; what: string; more?: string };

type MatchMessageProps = {
	frame: Watched<MatchFrame>;
	gearProblem: Watched<GearProblem | null>;
};

/** The one message that matters most now, if there is any. */
const useMessage = ({
	frame,
	gearProblem,
}: MatchMessageProps): Message | null => {
	const isDead = useWatched(frame, ({ hero }) => hero.death !== null);
	const helpless = useWatched(frame, ({ hero }) => whyHelpless(hero));
	const isCovered = useWatched(
		frame,
		({ state, isCovered }) => isCovered && !state.result,
	);
	const problem = useWatched(gearProblem, (shown) => shown);

	if (helpless !== null) {
		return isDead
			? { icon: "skull", what: helpless, more: "Your gold keeps coming in" }
			: { icon: "stun", what: helpless };
	}
	if (isCovered) return { what: coveredText.what, more: coveredText.todo };
	return problem && { icon: "warn", ...problem };
};

/** The one place for messages, under the score. */
export const MatchMessage = (props: MatchMessageProps) => {
	const message = useMessage(props);
	// It is there without a message too, or a screen reader wouldn't say the first.
	return (
		<div className="hud-message" role="status">
			{message && (
				<p className="framed">
					{message.icon && <PixelIcon name={message.icon} />}
					<span>
						{/* A single word has room to be larger. */}
						<span className={message.icon === "stun" ? "large" : undefined}>
							{message.what}
						</span>
						{message.more && <small>{message.more}</small>}
					</span>
				</p>
			)}
		</div>
	);
};
