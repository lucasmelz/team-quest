import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import {
	NAME_LENGTH,
	type Player,
	type RoomSession,
	type Settings,
} from "../online/session/room";
import { canMoveTo, fits, peopleIn } from "../online/session/seating";
import type { Difficulty } from "../sim/bots";
import { SEATS, TEAMS, TEAM_SIZES, fillTeams } from "../sim/seats";
import type { Team } from "../sim/state";
import {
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

type TeamSeatsProps = Omit<LobbyProps, "link" | "onRename"> & { team: Team };

/** Who has the three Seats of a team, and who can still take them. */
const TeamSeats = ({
	team,
	players,
	playerId,
	settings: { teamSize },
	onSit,
	host,
}: TeamSeatsProps) => {
	const inMatch = fillTeams(
		players.map(({ seat }) => seat),
		teamSize,
	);
	const title = `${teamNames[team]} team`;
	return (
		<section className="team" data-team={team} aria-label={title}>
			<h2>{title}</h2>
			<ul>
				{SEATS.filter((seat) => seat.team === team).map((seat) => {
					const player = players.find((each) => each.seat === seat.id);
					const isBot = !player && inMatch.includes(seat);
					const className = classNames[seat.heroClass];
					return (
						<li key={seat.id}>
							<span className="seat-class">{className}</span>
							<span className="seat-player" data-free={!player || undefined}>
								{player ? playerName(player) : isBot ? "Bot" : "Empty"}
								{player?.id === playerId && " (you)"}
							</span>
							{canMoveTo(players, teamSize, playerId, seat.id) && (
								<button
									type="button"
									aria-label={`Move to ${teamNames[team]} ${className}`}
									onClick={() => onSit(seat.id)}
								>
									Move
								</button>
							)}
							{host && player && player.id !== playerId && (
								<button
									type="button"
									aria-label={`Remove ${playerName(player)}`}
									onClick={() => host.remove(player.id)}
								>
									Remove
								</button>
							)}
						</li>
					);
				})}
			</ul>
		</section>
	);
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
			<h1>Room</h1>
			<Invite link={link} />
			{player && <NameField player={player} onRename={onRename} />}
			<div className="teams">
				{TEAMS.map((team) => (
					<TeamSeats key={team} team={team} {...room} />
				))}
			</div>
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
