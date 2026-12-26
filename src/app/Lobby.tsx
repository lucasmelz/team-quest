import type { ReactNode } from "react";
import { Link } from "react-router";
import type {
	Player,
	RoomSession,
	ServerStatus,
	Settings,
} from "../online/session/room";
import { fits } from "../online/session/seating";
import { TEAMS, TEAM_SIZES } from "../sim/seats";
import type { Team } from "../sim/state";
import { HeroCard, TeamSection } from "./HeroCard";
import { LobbyScreen } from "./LobbyScreen";
import { MuteButton } from "./MuteButton";
import { NameField } from "./NameField";
import { type HeroOption, ofTeam, optionsInLobby } from "./heroOptions";
import { RemoveIcon, SwapIcon } from "./icons";
import { aboutNoLink, useCopy } from "./invite";
import { aboutTeams, sizeProblem } from "./matchSettings";
import { DIFFICULTIES, difficultyNames, sizeName } from "./names";

export type LobbyProps = {
	players: readonly Player[];
	/** The player's own id. */
	playerId: number;
	settings: Settings;
	/** The link only works while it is reached. */
	server: ServerStatus;
	/** Opens this Room for whoever has it. */
	link: string;
	onSit: (seat: number) => void;
	onRename: (name: string) => void;
	/** What only the Host can do, or null for a Guest. */
	host: RoomSession["host"];
};

const Invite = ({ link }: { link: string }) => {
	const { copied, copy } = useCopy(link);
	return (
		<div className="field invite">
			<label htmlFor="invite-link">
				Send this link to up to five friends, or start alone:
			</label>
			<div>
				<input
					id="invite-link"
					readOnly
					value={link}
					onFocus={(event) => event.currentTarget.select()}
				/>
				<button type="button" onClick={copy}>
					{copied ? "Copied" : "Copy link"}
				</button>
			</div>
		</div>
	);
};

const actionIcons = { remove: <RemoveIcon />, swap: <SwapIcon /> };

type TeamCardsProps = {
	team: Team;
	options: readonly HeroOption[];
};

/** The three Heroes of a team. A click on a free one takes it. */
const TeamCards = ({ team, options }: TeamCardsProps) => (
	<TeamSection team={team}>
		{ofTeam(options, team).map((option) => {
			const { seat, action } = option;
			return (
				<li key={seat.id}>
					<HeroCard option={option} />
					{action && (
						<button
							// Or the focus would stay when Remove turns into Swap.
							key={action.kind}
							type="button"
							className="hero-corner"
							aria-label={action.label}
							title={action.title}
							onClick={action.onAct}
						>
							{actionIcons[action.kind]}
						</button>
					)}
				</li>
			);
		})}
	</TeamSection>
);

type ChoiceProps<Option> = {
	name: string;
	options: readonly Option[];
	chosen: Option;
	nameOf: (option: Option) => string;
	isDisabled?: (option: Option) => boolean;
	onChoose: (option: Option) => void;
	children?: ReactNode;
};

const Choice = <Option extends string | number>({
	name,
	options,
	chosen,
	nameOf,
	isDisabled = () => false,
	onChoose,
	children,
}: ChoiceProps<Option>) => (
	<div className="choice" role="group" aria-label={name}>
		<span aria-hidden>{name}:</span>
		{options.map((option) => (
			<button
				key={option}
				type="button"
				className="small-button"
				aria-pressed={option === chosen}
				disabled={isDisabled(option)}
				onClick={() => onChoose(option)}
			>
				{nameOf(option)}
			</button>
		))}
		{children}
	</div>
);

/** Who plays what in the next match, before it starts and between matches. */
export const Lobby = ({ server, link, onRename, ...room }: LobbyProps) => {
	const { players, playerId, settings, host } = room;
	const { teamSize, difficulty } = settings;
	const player = players.find(({ id }) => id === playerId);
	const problem = sizeProblem(players);
	const options = optionsInLobby(room);
	return (
		<LobbyScreen
			fields={
				<>
					{player && <NameField player={player} onRename={onRename} />}
					{server === "reached" ? (
						<Invite link={link} />
					) : (
						<p role="status" className="no-invite">
							{aboutNoLink({
								server,
								isAlone: players.length === 1,
								isHost: host !== null,
							})}
						</p>
					)}
				</>
			}
			teams={TEAMS.map((team) => (
				<TeamCards key={team} team={team} options={options} />
			))}
			bar={
				<>
					<div className="lobby-leave">
						<Link to="/" className="small-button">
							Leave
						</Link>
						<MuteButton />
					</div>
					<div className="lobby-match">
						{host && (
							<div className="settings">
								<Choice
									name="Team size"
									options={TEAM_SIZES}
									chosen={teamSize}
									nameOf={sizeName}
									isDisabled={(size) => !fits(players, size)}
									onChoose={host.setTeamSize}
								>
									{problem && <p>{problem}</p>}
								</Choice>
								<Choice
									name="Bots"
									options={DIFFICULTIES}
									chosen={difficulty}
									nameOf={(level) => difficultyNames[level]}
									onChoose={host.setDifficulty}
								/>
							</div>
						)}
						<p>{aboutTeams[teamSize]}</p>
						{!host && (
							<p>
								{sizeName(teamSize)}, with bots on {difficultyNames[difficulty]}.
								Waiting for the Host to start the match.
							</p>
						)}
					</div>
					{host && (
						<button
							type="button"
							className="button framed start"
							onClick={host.start}
						>
							Start
						</button>
					)}
				</>
			}
		/>
	);
};
