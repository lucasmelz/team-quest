import type { ReactNode } from "react";
import type { Team } from "../sim/state";
import { HeroPicture } from "./HeroPicture";
import { type HeroOption, labelOf } from "./heroOptions";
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
	option: HeroOption;
};

/**
 * The Hero on their ring, and what is under them. All of it is one button,
 * also when nothing happens, so that it keeps the focus once it is taken.
 */
export const HeroButton = ({
	option,
	children,
}: HeroCardProps & { children: ReactNode }) => {
	const { seat, isOwn, isClosed, isLeftOut, onTake } = option;
	return (
		<button
			type="button"
			className="hero-card"
			aria-label={labelOf(option)}
			aria-pressed={isOwn}
			disabled={!isOwn && !onTake}
			data-team={seat.team}
			data-closed={isClosed || undefined}
			data-left-out={isLeftOut || undefined}
			onClick={onTake}
		>
			<span className="hero-stand">
				<HeroPicture team={seat.team} heroClass={seat.heroClass} />
			</span>
			{children}
		</button>
	);
};

/** One Hero to choose. A click on a free one takes it. */
export const HeroCard = ({ option }: HeroCardProps) => {
	const { seat, status, onTake } = option;
	const className = classNames[seat.heroClass];
	return (
		<HeroButton option={option}>
			<span className="hero-plate framed">
				<span className="hero-class">{className}</span>
				<span className="hero-about">{classAbout[seat.heroClass]}</span>
				<span className="hero-status">
					<span>{status}</span>
					{onTake && <span>Play as {className}</span>}
				</span>
			</span>
		</HeroButton>
	);
};
