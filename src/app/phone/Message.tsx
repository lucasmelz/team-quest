import { type ReactNode, useId } from "react";
import { Link } from "react-router";
import { aboutLeaving, type LeaveRoomProps } from "../LeaveRoom";
import { aboutPause, type MatchPausedProps } from "../MatchPaused";
import { PixelIcon } from "../icons";
import { Cover } from "./Panel";
import "./menu.css";
import { tapAtOnce } from "./tapAtOnce";

type MessageProps = {
	title: string;
	text?: string;
	/** For a question. It is the answer to a tap next to it, and to Escape. */
	onDismiss?: () => void;
	/** Whether a screen reader says it at once. */
	isAlert?: boolean;
	/** The buttons. */
	children: ReactNode;
};

/** A few words in the middle of the screen, and what the player can do. */
const Message = ({ title, text, onDismiss, isAlert, children }: MessageProps) => {
	const textId = useId();
	return (
		<div className="match-panels" onTouchEnd={tapAtOnce}>
			<Cover
				label={title}
				className={text ? "phone-message" : "phone-message short"}
				{...(text && { describedBy: textId })}
				{...(onDismiss && { onClose: onDismiss, role: "alertdialog" })}
			>
				<div role={isAlert ? "alert" : undefined}>
					<h1>{title}</h1>
					{text && <p id={textId}>{text}</p>}
				</div>
				<div className="phone-answers">{children}</div>
			</Cover>
		</div>
	);
};

/** These cover the menu, so they need one of their own. */
const LeaveLink = () => (
	<Link to="/" className="phone-button framed">
		<PixelIcon name="leave" />
		Leave
	</Link>
);

/** Covers a match on a phone that stands still, and says why. */
export const PhoneMatchPaused = ({ why, isHost, onGoOn }: MatchPausedProps) =>
	why === "by-choice" ? (
		<Message title="Paused">
			<button type="button" className="phone-button gold framed" onClick={onGoOn}>
				<PixelIcon name="play" />
				Go on
			</button>
			<LeaveLink />
		</Message>
	) : (
		<Message {...aboutPause(why, isHost)} isAlert>
			<LeaveLink />
		</Message>
	);

/** The same as in a match, for a Guest who has lost the Host in the lobby. */
export const PhoneReconnecting = ({ text }: { text: string }) => (
	<Message title="Host reconnecting…" text={text} isAlert>
		<LeaveLink />
	</Message>
);

/** Asks a Host on a phone who is about to leave. */
export const PhoneLeaveRoom = ({ hasGuests, onLeave, onStay }: LeaveRoomProps) => {
	const { text, leave } = aboutLeaving(hasGuests);
	return (
		<Message title="Leave the Room?" text={text} onDismiss={onStay}>
			<button type="button" className="phone-button gold framed" onClick={onStay}>
				Stay
			</button>
			<button type="button" className="phone-button framed" onClick={onLeave}>
				<PixelIcon name="leave" />
				{leave}
			</button>
		</Message>
	);
};
