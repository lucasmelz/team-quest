import { useEffect } from "react";
import type { PhoneLink } from "../../game/phoneLink";
import { AbilityButton } from "./AbilityButton";
import { AttackButton } from "./AttackButton";
import { GearButtons } from "./GearButtons";
import { JoystickPad } from "./JoystickPad";
import { MatchHud } from "./MatchHud";
import { useLetGo } from "./useLetGo";
import { useWatched } from "./useWatched";

type MatchOverlayProps = {
	link: PhoneLink;
	/** Whether something covers the match, such as a panel or the results. */
	isBlocked: boolean;
};

/** Everything over the game that belongs to a match on a phone. */
export const MatchOverlay = ({ link, isBlocked }: MatchOverlayProps) => {
	useLetGo(link.touch.letGo, isBlocked);
	const isDead = useWatched(link.frame, (shown) => Boolean(shown?.hero.death));

	// No menu from a long press, also not on the picture.
	useEffect(() => {
		const prevent = (event: Event) => event.preventDefault();
		document.addEventListener("contextmenu", prevent);
		return () => document.removeEventListener("contextmenu", prevent);
	}, []);

	return (
		<div className="match-overlay" inert={isBlocked}>
			<MatchHud {...link} />
			{!isDead && <JoystickPad joystick={link.touch.joystick} />}
			<GearButtons link={link} isBlocked={isBlocked} />
			<AbilityButton slot="q" link={link} />
			<AbilityButton slot="e" link={link} />
			<AttackButton {...link} />
		</div>
	);
};
