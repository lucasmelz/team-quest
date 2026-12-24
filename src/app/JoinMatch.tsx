import { Link } from "react-router";
import type { RoomState } from "../online/session/room";
import { SEATS, TEAMS } from "../sim/seats";
import { HeroCard, TeamSection } from "./HeroCard";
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
	<main className="screen lobby">
		<h1>Choose your Hero</h1>
		<p>The match is on. Take over a Hero that a bot is playing.</p>
		<NameField player={{ id: playerId, name }} onRename={onRename} />
		<div className="teams">
			{TEAMS.map((team) => (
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
		</div>
		{bots.some(
			(id) => !open.includes(id) && players.every(({ seat }) => seat !== id),
		) && (
			<p>A reserved Hero is kept for a minute, in case its player comes back.</p>
		)}
		<Link to="/">Leave</Link>
	</main>
);
