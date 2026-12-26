import { useEffect, useRef } from "react";

export type LeaveRoomProps = {
	/** Whether anyone else is in the Room. */
	hasGuests: boolean;
	onLeave: () => void;
	onStay: () => void;
};

/** What leaving means, and what the button for it says. */
export const aboutLeaving = (hasGuests: boolean) => ({
	text: `You are the Host, so the Room ends${hasGuests ? " for everyone" : ""}, and nobody can go on with it.`,
	leave: hasGuests ? "End it for everyone" : "Leave",
});

/** Asks a Host who is about to leave, because the Room ends with that. */
export const LeaveRoom = ({ hasGuests, onLeave, onStay }: LeaveRoomProps) => {
	const { text, leave } = aboutLeaving(hasGuests);
	const dialogRef = useRef<HTMLElement>(null);
	// Takes the focus, but no button does, or a player who still attacks with
	// Space would press it.
	useEffect(() => dialogRef.current?.focus(), []);
	return (
		<section
			ref={dialogRef}
			className="paused leave-room"
			role="alertdialog"
			aria-labelledby="leave-title"
			aria-describedby="leave-text"
			tabIndex={-1}
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				// Or it would also pause the match.
				event.stopPropagation();
				onStay();
			}}
		>
			<h1 id="leave-title">Leave the Room?</h1>
			<p id="leave-text">{text}</p>
			<div className="buttons">
				<button type="button" className="button framed" onClick={onStay}>
					Stay
				</button>
				<button
					type="button"
					className="button other framed"
					onClick={onLeave}
				>
					{leave}
				</button>
			</div>
		</section>
	);
};
