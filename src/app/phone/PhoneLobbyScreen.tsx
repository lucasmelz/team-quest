import type { ReactNode } from "react";
import { Link } from "react-router";
import type { Player } from "../../online/session/room";
import { TEAMS } from "../../sim/seats";
import { HeroButton } from "../HeroCard";
import { useMute } from "../MuteButton";
import { type HeroOption, ofTeam } from "../heroOptions";
import { PixelIcon } from "../icons";
import { classNames, teamNames } from "../names";
import { sceneryStyle } from "../scenery";
import { NameButton } from "./NameButton";
import "./lobby.css";
import { useScreen } from "./useScreen";

type HeroProps = {
	option: HeroOption;
	/** What is on the button of a Hero that can be taken. */
	take: string;
};

/** One Hero. The whole card is the button. */
const Hero = ({ option, take }: HeroProps) => {
	const { seat, status, isOwn, isClosed, onTake, action } = option;
	return (
		<li>
			<HeroButton option={option}>
				<span className="hero-plate framed">
					<span className="hero-class">{classNames[seat.heroClass]}</span>
					<span className="hero-status">
						{isClosed && <PixelIcon name="lock" />}
						<span>{status}</span>
					</span>
					{onTake && (
						<span className="phone-take">
							<PixelIcon name="hand" />
							{take}
						</span>
					)}
					{isOwn && <PixelIcon name="check" />}
				</span>
			</HeroButton>
			{action && (
				<button
					// Or the focus would stay when Remove turns into Swap.
					key={action.kind}
					type="button"
					className="phone-button framed phone-corner"
					aria-label={action.label}
					onClick={action.onAct}
				>
					<PixelIcon name={action.kind === "remove" ? "x" : "swap"} />
				</button>
			)}
		</li>
	);
};

type PhoneLobbyScreenProps = {
	options: readonly HeroOption[];
	take: string;
	player: Pick<Player, "id" | "name"> | undefined;
	onRename: (name: string) => void;
	/** At the end of the top bar. */
	invite?: ReactNode;
	/** The bar at the bottom. */
	bar: ReactNode;
};

/** Where someone on a phone picks a Hero: all of it on one screen. */
export const PhoneLobbyScreen = ({
	options,
	take,
	player,
	onRename,
	invite,
	bar,
}: PhoneLobbyScreenProps) => {
	const { small, large } = useScreen();
	const { muted, toggle } = useMute();
	return (
		<main
			className="phone-lobby scenery"
			style={sceneryStyle("road")}
			data-small={small || undefined}
			data-large={large || undefined}
		>
			<header>
				<Link to="/" className="phone-button framed" aria-label="Leave">
					<PixelIcon name="leave" />
					{!small && "Leave"}
				</Link>
				<h1>Choose your Hero</h1>
				<button
					type="button"
					className="phone-button framed"
					aria-label="Mute sounds"
					aria-pressed={muted}
					onClick={toggle}
				>
					<PixelIcon name={muted ? "mute" : "sound"} />
				</button>
				{player && <NameButton player={player} onRename={onRename} />}
				{invite}
			</header>
			<div className="phone-teams">
				{TEAMS.map((team) => (
					<section
						key={team}
						aria-label={`${teamNames[team]} team`}
						data-team={team}
					>
						<h2>{teamNames[team]} team</h2>
						<ul>
							{ofTeam(options, team).map((option) => (
								<Hero key={option.seat.id} option={option} take={take} />
							))}
						</ul>
					</section>
				))}
			</div>
			<footer>{bar}</footer>
		</main>
	);
};
