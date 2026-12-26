import { gearIconOf } from "../../game/icons";
import type { PhoneLink } from "../../game/phoneLink";
import { AimRing } from "./AimRing";
import { RoundButton, RoundIcon } from "./RoundButton";
import { useIsHelpless } from "./useIsHelpless";
import { useWatched } from "./useWatched";

/** The same corners as around an enemy, because auto-aim is back there. */
const AutoAimIcon = () => (
	<svg
		className="icon"
		aria-hidden
		viewBox="0 0 11 11"
		fill="currentColor"
		shapeRendering="crispEdges"
	>
		<path d="M0 0h4v2H2v2H0zM7 0h4v4H9V2H7zM0 7h2v2h2v2H0zM9 7h2v4H7V9h2z" />
	</svg>
);

/** Attacks for as long as it is held. A drag from it aims by hand. */
export const AttackButton = ({ touch, frame }: PhoneLink) => {
	const { attack } = touch;
	const stage = useWatched(attack.view, (drag) => drag?.stage ?? null);
	const isHelpless = useIsHelpless(frame);
	/** What the Hero carries. Nothing until there is a match. */
	const weapon = useWatched(
		frame,
		(shown) =>
			shown &&
			`assets/${gearIconOf(shown.hero.heroClass, "weapon", shown.hero.gear)}.png`,
	);
	return (
		<RoundButton
			label="Attack"
			size={88}
			state={
				isHelpless
					? "off"
					: stage === null
						? "ready"
						: stage === "pressed"
							? "pressed"
							: "away"
			}
			className="attack-button"
			target={attack}
			around={
				// It comes back after a stun, if the thumb is still there.
				weapon &&
				!isHelpless && (
					<AimRing drag={attack.view} icon={weapon} middle={<AutoAimIcon />} />
				)
			}
		>
			{weapon && <RoundIcon src={weapon} size={64} />}
		</RoundButton>
	);
};
