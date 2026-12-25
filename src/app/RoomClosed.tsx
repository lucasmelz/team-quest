import { Link } from "react-router";
import type { RoomProblem } from "../online/session/room";

type NextStep = "refresh" | "new-room";

type Problem = {
	title: string;
	text: string;
	/** The buttons, with the best one first. */
	next: readonly { step: NextStep; button: string }[];
};

const TRY_AGAIN = { step: "refresh", button: "Try again" } as const;
const OPEN_A_ROOM = { step: "new-room", button: "Open a Room" } as const;

const PROBLEMS: Record<RoomProblem, Problem> = {
	version: {
		title: "Different versions",
		text: "You and the Host have different versions of the game. Refresh this page to get the newest one. If that doesn't help, ask the Host to refresh too.",
		next: [{ step: "refresh", button: "Refresh" }],
	},
	"not-loaded": {
		title: "The game didn't load",
		text: "Check your connection and try again.",
		next: [TRY_AGAIN],
	},
	"no-server": {
		title: "Couldn't reach the server",
		text: "The server that connects players didn't answer. Check your connection, or try another network. You can also open a Room yourself and play with bots.",
		next: [TRY_AGAIN, OPEN_A_ROOM],
	},
	"could-not-connect": {
		title: "Couldn't connect",
		text: "The Room is there, but you couldn't reach its Host. Some networks block direct connections. Try another network, such as mobile data, or open a Room yourself.",
		next: [TRY_AGAIN, OPEN_A_ROOM],
	},
	"not-found": {
		title: "Room not found",
		text: "Its Host may have left, or the link may be incomplete. Ask for a new link, or open a Room yourself.",
		next: [OPEN_A_ROOM],
	},
	full: {
		title: "Room full",
		text: "There is no free Hero for you now. Ask the Host for larger teams, or open a Room yourself.",
		next: [OPEN_A_ROOM],
	},
	elsewhere: {
		title: "Open in another tab",
		text: "You went on in another tab or window of this browser.",
		next: [{ step: "refresh", button: "Play here" }],
	},
	removed: {
		title: "You were removed",
		text: "The Host removed you from this Room, so this browser can't come back to it. You can open a Room yourself.",
		next: [OPEN_A_ROOM],
	},
	ended: {
		title: "The Host left",
		text: "That ends the Room for everyone. You can open one yourself.",
		next: [OPEN_A_ROOM],
	},
	"host-lost": {
		title: "Lost the Host",
		text: "The connection to them was lost, and didn't come back within 30 seconds.",
		next: [TRY_AGAIN],
	},
	over: {
		title: "This Room has ended",
		text: "It ends for everyone when you, its Host, leave it or are gone for more than 30 seconds.",
		next: [OPEN_A_ROOM],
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
	const { title, text, next } = PROBLEMS[problem];
	return (
		<main className="screen">
			<h1>{title}</h1>
			<p role="alert">{text}</p>
			<div className="buttons">
				{next.map(({ step, button }, index) => (
					<button
						key={step}
						type="button"
						className={index === 0 ? "button framed" : "button other framed"}
						onClick={step === "refresh" ? onRefresh : onNewRoom}
					>
						{button}
					</button>
				))}
			</div>
			<Link to="/">Back to the menu</Link>
		</main>
	);
};
