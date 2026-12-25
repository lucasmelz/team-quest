import type { ReactNode } from "react";
import type { Seat } from "../sim/seats";
import type { Team } from "../sim/state";
import { HeroPicture } from "./HeroPicture";
import { classAbout, classNames, teamNames } from "./names";

type TeamSectionProps = {
	team: Team;
	/** A list item for each Hero. */
	children: ReactNode;
};

/** The Heroes of one team, side by side. */
export const TeamSection = ({ team, children }: TeamSectionProps) => (
	<section
		className="team"
		aria-label={`${teamNames[team]} team`}
	>
		<h2 className="visually-hidden">{teamNames[team]} team</h2>
		<ul>{children}</ul>
	</section>
);

type HeroCardProps = {
	seat: Seat;
	/** Who plays it, or why nobody does. */
	status: string;
	isOwn?: boolean;
	/** Nobody can take it now. */
	isClosed?: boolean;
	/** Leaves only a silhouette, because the Hero isn't in the match. */
	isLeftOut?: boolean;
	/** Takes the Hero. Without it, the player can't. */
	onTake?: (() => void) | undefined;
};

/** One Hero to choose. A click on a free one takes it. */
export const HeroCard = ({
	seat: { team, heroClass },
	status,
	isOwn = false,
	isClosed = false,
	isLeftOut = false,
	onTake,
}: HeroCardProps) => (
	// Always a button, so that it keeps the focus once it is taken.
	<button
		type="button"
		className="hero-card"
		aria-label={`${onTake ? "Play as " : ""}${teamNames[team]} ${classNames[heroClass]}: ${status}`}
		aria-pressed={isOwn}
		disabled={!isOwn && !onTake}
		data-team={team}
		data-closed={isClosed || undefined}
		data-left-out={isLeftOut || undefined}
		onClick={onTake}
	>
		<span className="hero-stand">
			<HeroPicture team={team} heroClass={heroClass} />
		</span>
		<span className="hero-plate framed">
			<span className="hero-class">{classNames[heroClass]}</span>
			<span className="hero-about">{classAbout[heroClass]}</span>
			<span className="hero-status">
				<span>{status}</span>
				{onTake && <span>Play as {classNames[heroClass]}</span>}
			</span>
		</span>
	</button>
);
