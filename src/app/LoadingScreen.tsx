import type { ReactNode } from "react";
import { abilityNames } from "../game/abilityNames";
import { abilityIcons } from "../game/icons";
import { abilitiesOf } from "../sim/abilities";
import type { Seat } from "../sim/seats";
import type { AbilityKey, HeroClass, Team } from "../sim/state";
import { HeroPicture } from "./HeroPicture";
import { abilityAbout } from "./abilityAbout";
import { classNames, teamNames } from "./names";
import { TouchControls } from "./phone/TouchControls";
import { useScreen } from "./phone/useScreen";
import { sceneryStyle } from "./scenery";

type ControlProps = {
	keys: readonly string[];
	name: string;
	about: string;
	/** Next to the keys. */
	children?: ReactNode;
};

/** Some keys and what they do. */
const Control = ({ keys, name, about, children }: ControlProps) => (
	<li>
		<span className="keys">
			{keys.map((key) => (
				<kbd key={key}>{key}</kbd>
			))}
			{children}
		</span>
		<span>
			<strong>{name}</strong>
			<span className="control-about">{about}</span>
		</span>
	</li>
);

const AbilityControl = ({
	heroClass,
	abilityKey,
}: {
	heroClass: HeroClass;
	abilityKey: AbilityKey;
}) => {
	const ability = abilitiesOf[heroClass][abilityKey];
	return (
		<Control
			keys={[abilityKey.toUpperCase()]}
			name={abilityNames[ability]}
			about={abilityAbout[ability]}
		>
			<img src={`assets/${abilityIcons[ability]}.png`} alt="" />
		</Control>
	);
};

type LoadingScreenProps = {
	team: Team;
	heroClass: HeroClass;
	/** Everyone in the match, of both teams. */
	seats: readonly Seat[];
	/** Only a Host can. */
	canPause: boolean;
	/** From 0 to 1. */
	progress: number;
};

/** How to play with a keyboard and a mouse. */
const KeyControls = ({
	heroClass,
	canPause,
}: Pick<LoadingScreenProps, "heroClass" | "canPause">) => (
	<ul>
		<Control
			keys={["W", "A", "S", "D"]}
			name="Move"
			about="Keep moving to dodge shots"
		/>
		<Control
			keys={["Left click"]}
			name="Attack"
			about="Aim with the mouse"
		/>
		<AbilityControl heroClass={heroClass} abilityKey="q" />
		<AbilityControl heroClass={heroClass} abilityKey="e" />
		<Control
			keys={["1", "2", "3"]}
			name="Buy gear"
			about="In your base, where you heal"
		/>
		{canPause ? (
			<Control
				keys={["Esc"]}
				name="Pause"
				about="Only while you play alone"
			/>
		) : (
			<Control keys={["M"]} name="Mute" about="Sounds on or off" />
		)}
	</ul>
);

/** Covers a match until there is something to see, and says how to play. */
export const LoadingScreen = ({
	team,
	heroClass,
	seats,
	canPause,
	progress,
}: LoadingScreenProps) => {
	const { phone } = useScreen();
	const percent = Math.floor(progress * 100);
	const isOwn = (seat: Seat) => seat.heroClass === heroClass;
	const walkers = seats
		.filter((seat) => seat.team === team)
		// They walk to the right, so the last one is in front.
		.sort((a, b) => Number(isOwn(a)) - Number(isOwn(b)));
	return (
		<div className={phone ? "phone-loading" : "loading"}>
			<div className="road scenery" style={sceneryStyle("road")} />
			<section
				className={phone ? "phone-guide framed" : "guide framed"}
				aria-labelledby="guide-title"
			>
				<h1 id="guide-title">
					You play the {teamNames[team]} {classNames[heroClass]}
				</h1>
				{phone ? (
					<TouchControls heroClass={heroClass} />
				) : (
					<KeyControls heroClass={heroClass} canPause={canPause} />
				)}
			</section>
			<div className={phone ? "phone-walkers" : "walkers"} aria-hidden>
				{walkers.map((seat) => (
					<HeroPicture
						key={seat.id}
						team={seat.team}
						heroClass={seat.heroClass}
						isWalking
					/>
				))}
			</div>
			<div className="loading-progress">
				<p>
					<span role="status">Loading art and sounds</span>
					<span>{percent}%</span>
				</p>
				<div
					className="framed"
					role="progressbar"
					aria-label="Loading"
					aria-valuenow={percent}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<div style={{ width: `${percent}%` }} />
				</div>
			</div>
		</div>
	);
};
