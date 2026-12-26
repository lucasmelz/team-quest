import { useState } from "react";
import { Link } from "react-router";
import { PixelIcon } from "../icons";
import { Cover } from "./Panel";
import { PhoneMuteButton } from "./PhoneMuteButton";
import "./menu.css";
import { tapAtOnce } from "./tapAtOnce";

/** Whether the menu is open, which also has to block the controls. */
export const useMatchMenu = () => {
	const [isOpen, setOpen] = useState(false);
	return {
		isOpen,
		onOpen: () => setOpen(true),
		onClose: () => setOpen(false),
	};
};

type MatchMenuProps = ReturnType<typeof useMatchMenu> & {
	/** Stops the match. Without it, there is no button for that. */
	onPause?: (() => void) | undefined;
};

/**
 * What a player can always do during a match on a phone, above everything but a
 * pause. The match goes on behind it.
 */
export const MatchMenu = ({ isOpen, onOpen, onClose, onPause }: MatchMenuProps) => (
	<div className="match-panels" onTouchEnd={tapAtOnce}>
		<button
			type="button"
			className="phone-button dark framed menu-button"
			aria-label="Menu"
			aria-haspopup="dialog"
			onClick={onOpen}
		>
			<PixelIcon name="menu" />
		</button>
		{isOpen && (
			<Cover label="Menu" className="match-menu" onClose={onClose}>
				{/* Right on top of the one that opened it. */}
				<button
					type="button"
					className="phone-button gold framed menu-button"
					aria-label="Close"
					onClick={onClose}
				>
					<PixelIcon name="x" />
				</button>
				<PhoneMuteButton />
				{onPause && (
					<button
						type="button"
						className="phone-button framed"
						onClick={() => {
							onClose();
							onPause();
						}}
					>
						<PixelIcon name="pause" />
						Pause
					</button>
				)}
				{/* The Host may still stay, and then the menu would be in the way. */}
				<Link to="/" className="phone-button framed" onClick={onClose}>
					<PixelIcon name="leave" />
					Leave
				</Link>
			</Cover>
		)}
	</div>
);
