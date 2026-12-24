import { useState } from "react";
import { Link } from "react-router";
import type { Player } from "../online/session/room";
import { classNames, teamNames } from "./names";

type LobbyProps = {
	players: readonly Player[];
	/** The player's own place. */
	playerId: number;
	/** Opens this Room for whoever has it. */
	link: string;
	/** Starts a match. Only the Host can. */
	onStart: (() => void) | undefined;
};

/** Who is in the Room, before and between matches. */
export const Lobby = ({ players, playerId, link, onStart }: LobbyProps) => {
	const [copied, setCopied] = useState(false);
	const isAlone = players.length < 2;
	return (
		<main className="screen">
			<h1>Room</h1>
			<div className="invite">
				<label htmlFor="invite-link">Send this link to up to five friends:</label>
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
			<ul className="players" aria-label="Players">
				{players.map(({ id, team, heroClass }) => (
					<li key={id} data-team={team}>
						{teamNames[team]} {classNames[heroClass]}
						{id === playerId && " (you)"}
					</li>
				))}
			</ul>
			{onStart ? (
				<>
					<button
						type="button"
						className="button"
						disabled={isAlone}
						onClick={onStart}
					>
						Start
					</button>
					{isAlone && <p>You can start as soon as a friend is here.</p>}
				</>
			) : (
				<p>Waiting for the Host to start the match.</p>
			)}
			<Link to="/">Leave</Link>
		</main>
	);
};
