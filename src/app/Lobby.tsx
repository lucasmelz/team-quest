import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import {
	NAME_LENGTH,
	type Player,
	type RoomSession,
	type Settings,
} from "../online/session/room";
import { canMoveTo, fits, lineUp, peopleIn, swapFor } from "../online/session/seating";
import type { Difficulty } from "../sim/bots";
import { SEATS, TEAMS, TEAM_SIZES, type TeamSize } from "../sim/seats";
import type { Team } from "../sim/state";
import { HeroPicture } from "./HeroPicture";
import {
	classAbout,
	classNames,
	difficultyNames,
	joinWords,
	playerName,
	sizeName,
	teamNames,
} from "./names";

const DIFFICULTIES: readonly Difficulty[] = ["easy", "normal"];

type LobbyProps = {
	players: readonly Player[];
	/** The player's own id. */
	playerId: number;
	settings: Settings;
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
		<div className="invite">
			<label htmlFor="invite-link">
				Send this link to up to five friends, or start alone:
			</label>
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
	);
};

type NameFieldProps = { player: Player; onRename: (name: string) => void };

const NameField = ({ player, onRename }: NameFieldProps) => {
	// The Host answers a little later, which would disturb the typing.
	const [name, setName] = useState(player.name);
	return (
		<div className="name">
			<label htmlFor="player-name">Your name:</label>
			<input
				id="player-name"
				value={name}
				placeholder={playerName({ ...player, name: "" })}
				maxLength={NAME_LENGTH}
				autoComplete="nickname"
				onChange={({ currentTarget }) => {
					setName(currentTarget.value);
					onRename(currentTarget.value);
				}}
			/>
		</div>
	);
};

type TeamCardsProps = Omit<LobbyProps, "link" | "onRename"> & { team: Team };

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
		<section
			className="team"
			data-team={team}
			aria-label={`${teamNames[team]} team`}
		>
			<h2>{teamNames[team]} team</h2>
			<ul>
				{SEATS.filter((seat) => seat.team === team).map(({ id, heroClass }) => {
					const player = players.find(({ seat }) => seat === id);
					const isOwn = player?.id === playerId;
					const isFree = canMoveTo(players, settings.teamSize, playerId, id);
					const isBot = !player && inMatch.some((seat) => seat.id === id);
					const other = SEATS.find(
						(seat) => seat.id === swapFor(players, settings, id),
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
							{/* Always a button, so that it keeps the focus once it is taken. */}
							<button
								type="button"
								className="hero-card"
								aria-label={`${isFree ? "Play as " : ""}${hero}: ${status}`}
								aria-pressed={isOwn}
								disabled={!isOwn && !isFree}
								data-closed={(!player && !isFree) || undefined}
								data-left-out={(!player && !isBot) || undefined}
								onClick={isFree ? () => onSit(id) : undefined}
							>
								<HeroPicture team={team} heroClass={heroClass} />
								<span className="hero-class">{classNames[heroClass]}</span>
								<span className="hero-about">{classAbout[heroClass]}</span>
								<span className="hero-status">
									<span>{status}</span>
									{isFree && <span>Play as {classNames[heroClass]}</span>}
								</span>
							</button>
							{host && player && !isOwn && (
								<button
									type="button"
									className="hero-corner remove"
									aria-label={`Remove ${playerName(player)}`}
									title={`Remove ${playerName(player)}`}
									onClick={() => host.remove(player.id)}
								>
									✕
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
									⇄
								</button>
							)}
						</li>
					);
				})}
			</ul>
		</section>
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
export const Lobby = ({ link, onRename, ...room }: LobbyProps) => {
	const { players, playerId, settings, host } = room;
	const { teamSize, difficulty } = settings;
	const player = players.find(({ id }) => id === playerId);
	const problem = sizeProblem(players);
	return (
		<main className="screen lobby">
			<Invite link={link} />
			{player && <NameField player={player} onRename={onRename} />}
			<h1>Choose your Hero</h1>
			<div className="teams">
				{TEAMS.map((team) => (
					<TeamCards key={team} team={team} {...room} />
				))}
			</div>
			<p>{aboutTeams[teamSize]}</p>
			{host ? (
				<>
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
					<button type="button" className="button" onClick={host.start}>
						Start
					</button>
				</>
			) : (
				<p>
					{sizeName(teamSize)}, with bots on {difficultyNames[difficulty]}.
					Waiting for the Host to start the match.
				</p>
			)}
			<Link to="/">Leave</Link>
		</main>
	);
};
