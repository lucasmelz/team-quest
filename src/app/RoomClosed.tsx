import { Link } from "react-router";
import type { RoomProblem } from "../online/session/room";

type NextStep = "refresh" | "new-room";

const PROBLEMS: Record<
	RoomProblem,
	{ title: string; text: string; next: NextStep; button: string }
> = {
	version: {
		title: "Different versions",
		text: "You and the Host have different versions of the game. Refresh this page to get the newest one. If that doesn't help, ask the Host to refresh too.",
		next: "refresh",
		button: "Refresh",
	},
	"could-not-connect": {
		title: "Couldn't connect",
		text: "Try again, or try another network.",
		next: "refresh",
		button: "Try again",
	},
	"not-found": {
		title: "Room not found",
		text: "Its Host may have left. Ask for a new link, or open a Room yourself.",
		next: "new-room",
		button: "Open a Room",
	},
	full: {
		title: "Room full",
		text: "There is no free Hero for you now. Ask the Host for larger teams, or open a Room yourself.",
		next: "new-room",
		button: "Open a Room",
	},
	elsewhere: {
		title: "Open in another tab",
		text: "You went on in another tab or window of this browser.",
		next: "refresh",
		button: "Play here",
	},
	removed: {
		title: "You were removed",
		text: "The Host removed you from this Room, so this browser can't come back to it. You can open a Room yourself.",
		next: "new-room",
		button: "Open a Room",
	},
	"host-lost": {
		title: "The Host is gone",
		text: "They left the Room, or the connection to them was lost.",
		next: "refresh",
		button: "Try again",
	},
};

type RoomClosedProps = {
	problem: RoomProblem;
	/** Loads the page again, which also enters the Room again. */
	onRefresh: () => void;
	onNewRoom: () => void;
};

/** Why the player isn't in the Room, and what they can do about it. */
export const RoomClosed = ({
	problem,
	onRefresh,
	onNewRoom,
}: RoomClosedProps) => {
	const { title, text, next, button } = PROBLEMS[problem];
	return (
		<main className="screen">
			<h1>{title}</h1>
			<p role="alert">{text}</p>
			<button
				type="button"
				className="button"
				onClick={next === "refresh" ? onRefresh : onNewRoom}
			>
				{button}
			</button>
			<Link to="/">Back to the menu</Link>
		</main>
	);
};
