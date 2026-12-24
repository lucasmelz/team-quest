import { type ReactNode, useEffect, useRef } from "react";
import type { EndedMatch } from "../game/scenes/MatchScene";
import type { MatchResult } from "../sim/state";
import { classNames, teamNames } from "./names";

const LEADS = {
	"core-health": "had the healthier Core",
	"tower-health": "had the healthier Tower",
	kills: "had more kills",
};

/** Why a match ended the way it did, in a sentence or two. */
const reasonOf = ({ end, winner, decidedBy }: MatchResult) => {
	const loser = winner === "blue" ? "red" : "blue";
	if (end === "core" && winner && decidedBy === "core-health") {
		return `${teamNames[winner]} destroyed the ${teamNames[loser]} Core.`;
	}
	const start =
		end === "core" ? "Both Cores fell at the same moment." : "The time ran out.";
	return winner
		? `${start} ${teamNames[winner]} ${LEADS[decidedBy]}.`
		: `${start} The teams were level on everything.`;
};

type ResultsProps = EndedMatch & {
	/** Who played each Hero, by its id. Left out if there is nobody to tell apart. */
	names?: Readonly<Record<number, string>>;
	/** What comes next, under the table. */
	children: ReactNode;
};

/** Who won a match and why, and how each Hero did. */
export const Results = ({
	result,
	heroes,
	playerId,
	names,
	children,
}: ResultsProps) => {
	const screenRef = useRef<HTMLElement>(null);
	// Takes the focus, so that a screen reader reads it. A button doesn't get
	// it, or a player who still attacks with Space would press it.
	useEffect(() => screenRef.current?.focus(), []);

	const { winner } = result;
	const inOrder = (["blue", "red"] as const).flatMap((team) =>
		heroes.filter((hero) => hero.team === team),
	);
	return (
		<section
			ref={screenRef}
			className="results"
			role="dialog"
			aria-labelledby="results-title"
			aria-describedby="results-reason"
			tabIndex={-1}
		>
			<h1 id="results-title" data-team={winner ?? undefined}>
				{winner ? `${teamNames[winner]} wins!` : "It's a draw"}
			</h1>
			<p id="results-reason">{reasonOf(result)}</p>
			<table>
				<thead>
					<tr>
						<th scope="col">Hero</th>
						{names && (
							<th scope="col" className="player">
								Player
							</th>
						)}
						<th scope="col">Kills</th>
						<th scope="col">Deaths</th>
						<th scope="col">Damage</th>
					</tr>
				</thead>
				<tbody>
					{inOrder.map(({ id, team, heroClass, kills, deaths, damage }) => (
						<tr key={id}>
							<th scope="row" data-team={team}>
								{teamNames[team]} {classNames[heroClass]}
								{id === playerId && " (you)"}
							</th>
							{names && <td className="player">{names[id]}</td>}
							<td>{kills}</td>
							<td>{deaths}</td>
							<td>{Math.round(damage).toLocaleString("en")}</td>
						</tr>
					))}
				</tbody>
			</table>
			{children}
		</section>
	);
};
