import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import type {
	Player,
	RoomSession,
	ServerStatus,
	Settings,
} from "../online/session/room";
import { canMoveTo, fits, lineUp, peopleIn, swapFor } from "../online/session/seating";
import { SEATS, TEAMS, TEAM_SIZES, type TeamSize } from "../sim/seats";
import type { Team } from "../sim/state";
import { HeroCard, TeamSection } from "./HeroCard";
import { LobbyScreen } from "./LobbyScreen";
import { MuteButton } from "./MuteButton";
import { NameField } from "./NameField";
import { RemoveIcon, SwapIcon } from "./icons";
import {
	DIFFICULTIES,
	classNames,
	difficultyNames,
	joinWords,
	playerName,
	sizeName,
	teamNames,
} from "./names";

type LobbyProps = {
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
	const [copied, setCopied] = useState(false);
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
				<button
					type="button"
					onClick={() => {
						navigator.clipboard.writeText(link).then(
							() => setCopied(true),
							// The link can still be copied by hand.
							(error: unknown) => console.error(error),
						);
					}}
				>
					{copied ? "Copied" : "Copy link"}
				</button>
			</div>
		</div>
	);
};

/** Instead of the link, while nobody could come in with it. */
const NoInvite = ({
	server,
	isAlone,
	isHost,
}: {
	server: Exclude<ServerStatus, "reached">;
	isAlone: boolean;
	isHost: boolean;
}) => (
	<p role="status" className="no-invite">
		{server === "connecting" ? (
			"Getting the link for your friends…"
		) : (
			<>
				The server that connects players isn't answering, so nobody new can join
				for now.{" "}
				{isHost &&
					`You can still ${isAlone ? "play with bots" : "start with everyone who is here"}. `}
				The link will be here once the server answers.
			</>
		)}
	</p>
);

type TeamCardsProps = Omit<LobbyProps, "server" | "link" | "onRename"> & {
	team: Team;
};

/** The three Heroes of a team. A click on a free one takes it. */
const TeamCards = ({
	team,
	players,
	playerId,
	settings,
	onSit,
	host,
}: TeamCardsProps) => {
	const inMatch = lineUp(players, settings);
	return (
		<TeamSection team={team}>
			{SEATS.filter((seat) => seat.team === team).map((seat) => {
				const { id, heroClass } = seat;
				const player = players.find((each) => each.seat === id);
				const isOwn = player?.id === playerId;
				const isFree = canMoveTo(players, settings.teamSize, playerId, id);
				const isBot = !player && inMatch.some((each) => each.id === id);
				const other = SEATS.find(
					(each) => each.id === swapFor(players, settings, id),
				);
				const hero = `${teamNames[team]} ${classNames[heroClass]}`;
				const status = isOwn
					? "You"
					: player
						? playerName(player)
						: isBot
							? "Bot"
							: isFree
								? "Left out"
								: "Team full";
				return (
					<li key={id}>
						<HeroCard
							seat={seat}
							status={status}
							isOwn={isOwn}
							isClosed={!player && !isFree}
							isLeftOut={!player && !isBot}
							onTake={isFree ? () => onSit(id) : undefined}
						/>
						{host && player && !isOwn && (
							<button
								type="button"
								className="hero-corner"
								aria-label={`Remove ${playerName(player)}`}
								title={`Remove ${playerName(player)}`}
								onClick={() => host.remove(player.id)}
							>
								<RemoveIcon />
							</button>
						)}
						{host && other && (
							<button
								type="button"
								className="hero-corner"
								aria-label={`Swap the bot's ${hero} for the ${classNames[other.heroClass]}`}
								title={`Swap for the ${classNames[other.heroClass]}`}
								onClick={() => host.swapBot(id)}
							>
								<SwapIcon />
							</button>
						)}
					</li>
				);
			})}
		</TeamSection>
	);
};

/** Which Heroes are in the match. */
const aboutTeams: Record<TeamSize, string> = {
	1: "Each team has one Hero, so two classes are left out.",
	2: "Each team has two Heroes, so one class is left out.",
	3: "Bots play the Heroes that nobody picks.",
};

/** Why some team sizes can't be picked now, or nothing if they all can. */
const sizeProblem = (players: readonly Player[]) => {
	const tooSmall = TEAM_SIZES.filter((size) => !fits(players, size));
	const reasons = TEAMS.filter(
		(team) => peopleIn(players, team) > (tooSmall[0] ?? Infinity),
	).map((team) => `${teamNames[team]} has ${peopleIn(players, team)} people`);
	return tooSmall.length > 0
		? `${joinWords(tooSmall.map(sizeName))} ${tooSmall.length > 1 ? "are" : "is"} too small: ${joinWords(reasons)}.`
		: null;
};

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
	return (
		<LobbyScreen
			fields={
				<>
					{player && <NameField player={player} onRename={onRename} />}
					{server === "reached" ? (
						<Invite link={link} />
					) : (
						<NoInvite
							server={server}
							isAlone={players.length === 1}
							isHost={host !== null}
						/>
					)}
				</>
			}
			teams={TEAMS.map((team) => (
				<TeamCards key={team} team={team} {...room} />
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
