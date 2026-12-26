import { Link } from "react-router";
import type { RoomState } from "../online/session/room";
import { TEAMS } from "../sim/seats";
import { HeroCard, TeamSection } from "./HeroCard";
import { LobbyScreen } from "./LobbyScreen";
import { NameField } from "./NameField";
import {
	ABOUT_RESERVED,
	MATCH_IS_ON,
	hasReserved,
	ofTeam,
	optionsInMatch,
} from "./heroOptions";

export type JoinMatchProps = Omit<RoomState & { phase: "choosing" }, "phase"> & {
	/** What the browser remembers, or empty. */
	name: string;
	onSit: (seat: number) => void;
	onRename: (name: string) => void;
};

/** For someone who comes in during a match: which bot's Hero they take over. */
export const JoinMatch = ({
	playerId,
	name,
	onRename,
	...match
}: JoinMatchProps) => {
	const options = optionsInMatch(match);
	return (
		<LobbyScreen
			fields={<NameField player={{ id: playerId, name }} onRename={onRename} />}
			teams={TEAMS.map((team) => (
				<TeamSection key={team} team={team}>
					{ofTeam(options, team).map((option) => (
						<li key={option.seat.id}>
							<HeroCard option={option} />
						</li>
					))}
				</TeamSection>
			))}
			bar={
				<>
					<div className="lobby-leave">
						<Link to="/" className="small-button">
							Leave
						</Link>
					</div>
					<div className="lobby-match">
						<p>{MATCH_IS_ON}</p>
						{hasReserved(options) && <p>{ABOUT_RESERVED}</p>}
					</div>
				</>
			}
		/>
	);
};
