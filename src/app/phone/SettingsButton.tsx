import { useState } from "react";
import type { Player, RoomSession, Settings } from "../../online/session/room";
import { fits } from "../../online/session/seating";
import { TEAM_SIZES } from "../../sim/seats";
import { PixelIcon } from "../icons";
import { aboutTeams, sizeProblem } from "../matchSettings";
import { DIFFICULTIES, difficultyNames, sizeName } from "../names";
import { Panel } from "./Panel";

type ChoiceProps<Option> = {
	name: string;
	options: readonly Option[];
	chosen: Option;
	nameOf: (option: Option) => string;
	isDisabled?: (option: Option) => boolean;
	onChoose: (option: Option) => void;
};

const Choice = <Option extends string | number>({
	name,
	options,
	chosen,
	nameOf,
	isDisabled = () => false,
	onChoose,
}: ChoiceProps<Option>) => (
	<div className="phone-choice" role="group" aria-label={name}>
		<span aria-hidden>{name}</span>
		{options.map((option) => (
			<button
				key={option}
				type="button"
				className={`phone-button framed ${option === chosen ? "gold" : ""}`}
				aria-pressed={option === chosen}
				disabled={isDisabled(option)}
				onClick={() => onChoose(option)}
			>
				{option === chosen && <PixelIcon name="check" />}
				{nameOf(option)}
			</button>
		))}
	</div>
);

type SettingsButtonProps = {
	players: readonly Player[];
	settings: Settings;
	host: NonNullable<RoomSession["host"]>;
};

/** What the Host has picked. A tap opens the panel to change it. */
export const SettingsButton = ({
	players,
	settings: { teamSize, difficulty },
	host,
}: SettingsButtonProps) => {
	const [isOpen, setOpen] = useState(false);
	const summary = `${sizeName(teamSize)} · ${difficultyNames[difficulty]} bots`;
	return (
		<>
			<button
				type="button"
				className="phone-button framed"
				aria-label={`Match settings: ${summary}`}
				onClick={() => setOpen(true)}
			>
				<PixelIcon name="tune" />
				{summary}
			</button>
			{isOpen && (
				<Panel
					title="Match settings"
					className="phone-settings"
					onClose={() => setOpen(false)}
				>
					<Choice
						name="Team size"
						options={TEAM_SIZES}
						chosen={teamSize}
						nameOf={sizeName}
						isDisabled={(size) => !fits(players, size)}
						onChoose={host.setTeamSize}
					/>
					<Choice
						name="Bots"
						options={DIFFICULTIES}
						chosen={difficulty}
						nameOf={(level) => difficultyNames[level]}
						onChoose={host.setDifficulty}
					/>
					<p>{sizeProblem(players) ?? aboutTeams[teamSize]}</p>
				</Panel>
			)}
		</>
	);
};
