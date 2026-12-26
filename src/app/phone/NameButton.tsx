import { useState } from "react";
import { flushSync } from "react-dom";
import type { Player } from "../../online/session/room";
import { NameField } from "../NameField";
import { PixelIcon } from "../icons";
import { playerName } from "../names";
import { Cover } from "./Panel";

type NameButtonProps = {
	player: Pick<Player, "id" | "name">;
	onRename: (name: string) => void;
};

/**
 * The player's name. A tap opens the field for it, at the top of the screen,
 * where the phone's keyboard doesn't cover it.
 */
export const NameButton = ({ player, onRename }: NameButtonProps) => {
	const [isOpen, setOpen] = useState(false);
	const close = () => setOpen(false);
	const name = playerName(player);
	return (
		<>
			<button
				type="button"
				className="phone-button framed phone-name-button"
				aria-label={`Change your name: ${name}`}
				// At once, because an iPhone only opens its keyboard for a field that
				// gets the focus during the tap.
				onClick={() => flushSync(() => setOpen(true))}
			>
				<PixelIcon name="pencil" />
				<span>{name}</span>
			</button>
			{isOpen && (
				<Cover label="Your name" className="phone-name" onClose={close}>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							close();
						}}
					>
						<NameField player={player} onRename={onRename} autoFocus />
						<button type="submit" className="phone-button gold framed">
							Done
						</button>
					</form>
				</Cover>
			)}
		</>
	);
};
