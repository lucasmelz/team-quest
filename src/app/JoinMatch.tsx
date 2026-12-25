import { Link } from "react-router";
import type { RoomState } from "../online/session/room";
import { SEATS, TEAMS } from "../sim/seats";
import { HeroCard, TeamSection } from "./HeroCard";
import { LobbyScreen } from "./LobbyScreen";
import { NameField } from "./NameField";
import { playerName } from "./names";

type JoinMatchProps = Omit<RoomState & { phase: "choosing" }, "phase"> & {
	/** What the browser remembers, or empty. */
	name: string;
	onSit: (seat: number) => void;
	onRename: (name: string) => void;
};

/** For someone who comes in during a match: which bot's Hero they take over. */
export const JoinMatch = ({
	players,
	playerId,
	bots,
	open,
	name,
	onSit,
	onRename,
}: JoinMatchProps) => (
	<LobbyScreen
		fields={<NameField player={{ id: playerId, name }} onRename={onRename} />}
		teams={TEAMS.map((team) => (
			<TeamSection key={team} team={team}>
				{SEATS.filter((seat) => seat.team === team).map((seat) => {
					const { id } = seat;
					const player = players.find((each) => each.seat === id);
					// Smaller teams don't have all three.
					if (!player && !bots.includes(id)) return null;
					const isOpen = open.includes(id);
					const status = isOpen
						? "Bot"
						: player
							? playerName(player)
							: "Reserved";
					return (
						<li key={id}>
							<HeroCard
								seat={seat}
								status={status}
								isClosed={!isOpen && !player}
								onTake={isOpen ? () => onSit(id) : undefined}
							/>
						</li>
					);
				})}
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
					<p>The match is on. Take over a Hero that a bot is playing.</p>
					{bots.some(
						(id) =>
							!open.includes(id) && players.every(({ seat }) => seat !== id),
					) && (
						<p>
							A reserved Hero is kept for a minute, in case its player comes back.
						</p>
					)}
				</div>
			</>
		}
	/>
);
