import { useState } from "react";
import { NAME_LENGTH, type Player } from "../online/session/room";
import { playerName } from "./names";

type NameFieldProps = {
	player: Pick<Player, "id" | "name">;
	onRename: (name: string) => void;
	/** Whether the player can type as soon as it is there. */
	autoFocus?: boolean;
};

/** What the others call the player. */
export const NameField = ({
	player,
	onRename,
	autoFocus = false,
}: NameFieldProps) => {
	// The Host answers a little later, which would disturb the typing.
	const [name, setName] = useState(player.name);
	return (
		<div className="field name">
			<label htmlFor="player-name">Your name:</label>
			<input
				id="player-name"
				value={name}
				placeholder={playerName({ ...player, name: "" })}
				maxLength={NAME_LENGTH}
				autoComplete="nickname"
				enterKeyHint="done"
				autoFocus={autoFocus}
				onChange={({ currentTarget }) => {
					setName(currentTarget.value);
					onRename(currentTarget.value);
				}}
			/>
		</div>
	);
};
