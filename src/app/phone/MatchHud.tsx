import type { Watched } from "../../game/Watched";
import { whereToBuy } from "../../game/match/gearTexts";
import { healthText } from "../../game/match/heroTexts";
import { formatMatchTime } from "../../game/match/matchTime";
import type { MatchFrame, PhoneLink } from "../../game/phoneLink";
import { maxHealth } from "../../sim/gear";
import { teamScore } from "../../sim/result";
import type { Team } from "../../sim/state";
import { CoinIcon, PixelIcon } from "../icons";
import { MatchMessage } from "./MatchMessage";
import { MinimapPicture } from "./MinimapPicture";
import { useWatched } from "./useWatched";

/** Each part watches only what it shows, so it seldom renders again. */
type PartProps = { frame: Watched<MatchFrame> };

const HealthBar = ({ frame }: PartProps) => {
	const text = useWatched(frame, ({ hero }) => healthText(hero));
	const left = useWatched(frame, ({ hero }) => Math.ceil(hero.health));
	const full = useWatched(frame, ({ hero }) => maxHealth(hero));
	const team = useWatched(frame, ({ hero }) => hero.team);
	return (
		<div
			className="hud-health framed"
			data-team={team}
			role="meter"
			aria-label="Health"
			aria-valuenow={left}
			aria-valuemin={0}
			aria-valuemax={full}
			aria-valuetext={text}
		>
			<span style={{ width: `${(left / full) * 100}%` }} />
			<span className="hud-outlined">{text}</span>
		</div>
	);
};

const Gold = ({ frame }: PartProps) => {
	const gold = useWatched(frame, ({ hero }) => hero.gold);
	// A bot buys for itself, and its message needs the room on a small phone.
	const canBuyInBase = useWatched(
		frame,
		({ hero, isCovered, map }) =>
			!isCovered && whereToBuy(hero, map.teams[hero.team].base) === "base",
	);
	return (
		<div className="hud-gold">
			<span className="hud-outlined" role="img" aria-label={`${gold} gold`}>
				<CoinIcon />
				{gold}
			</span>
			{canBuyInBase && (
				<span className="hud-hint framed">
					<PixelIcon name="up" />
					Buy in your base
				</span>
			)}
		</div>
	);
};

const TeamScore = ({ frame, team }: PartProps & { team: Team }) => (
	<span data-team={team}>
		{useWatched(frame, ({ state }) => teamScore(state.heroes, team))}
	</span>
);

const Score = ({ frame }: PartProps) => (
	<div className="hud-score framed" role="group" aria-label="Score and time">
		<TeamScore frame={frame} team="blue" />
		<span>{useWatched(frame, ({ state }) => formatMatchTime(state.step))}</span>
		<TeamScore frame={frame} team="red" />
	</div>
);

/** All that a player of a phone reads during a match, away from the thumbs. */
export const MatchHud = ({ frame, gearProblem }: PhoneLink) => {
	const hasBegun = useWatched(frame, (shown) => shown !== null);
	if (!hasBegun) return null;
	// Once there is a frame, there always is one.
	const begun = frame as Watched<MatchFrame>;
	return (
		<div className="hud">
			<HealthBar frame={begun} />
			<Gold frame={begun} />
			<Score frame={begun} />
			<MinimapPicture frame={begun} />
			<MatchMessage frame={begun} gearProblem={gearProblem} />
		</div>
	);
};
