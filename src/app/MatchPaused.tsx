import type { Pause } from "../online/session/room";

type MatchPausedProps = {
	why: Pause;
	isHost: boolean;
	/** Only for a pause that the player chose. */
	onGoOn: () => void;
};

/** Covers a match that stands still, and says why. */
export const MatchPaused = ({ why, isHost, onGoOn }: MatchPausedProps) => {
	if (why === "by-choice") {
		return (
			<div role="dialog" aria-label="Paused" className="paused">
				<h1>Paused</h1>
				<button type="button" className="button framed" onClick={onGoOn}>
					Go on
				</button>
				<p>Or press Esc</p>
			</div>
		);
	}
	const [title, text] =
		why === "players-away"
			? ["Get ready…", "The match goes on in a moment, once everyone is back."]
			: isHost
				? [
						"Reconnecting…",
						"You lost the connection, so the match is paused. The Room ends if you aren't back within 30 seconds.",
					]
				: [
						"Host reconnecting…",
						"The match is paused. The Room ends if they aren't back within 30 seconds.",
					];
	return (
		<div role="alert" className="paused">
			<h1>{title}</h1>
			<p>{text}</p>
		</div>
	);
};
