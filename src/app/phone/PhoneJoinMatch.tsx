import { useState } from "react";
import type { JoinMatchProps } from "../JoinMatch";
import {
	ABOUT_RESERVED,
	MATCH_IS_ON,
	hasReserved,
	optionsInMatch,
} from "../heroOptions";
import { PhoneLobbyScreen } from "./PhoneLobbyScreen";

/** For someone who comes in during a match, on a phone. */
export const PhoneJoinMatch = ({
	playerId,
	name: firstName,
	onRename,
	...match
}: JoinMatchProps) => {
	// Nobody else shows it yet, so nothing comes back from the Host.
	const [name, setName] = useState(firstName);
	const options = optionsInMatch(match);
	return (
		<PhoneLobbyScreen
			options={options}
			take="Take over"
			player={{ id: playerId, name }}
			onRename={(typed) => {
				setName(typed);
				onRename(typed);
			}}
			bar={
				<p>
					{MATCH_IS_ON}{" "}
					{hasReserved(options) && (
						<span className="phone-quiet">{ABOUT_RESERVED}</span>
					)}
				</p>
			}
		/>
	);
};
