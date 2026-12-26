import { useCallback } from "react";
import type { Watched } from "../../game/Watched";
import { abilityNames } from "../../game/abilityNames";
import { abilityIcons } from "../../game/icons";
import { isAimed } from "../../game/input/autoAim";
import type { MatchFrame, PhoneLink } from "../../game/phoneLink";
import { abilitiesOf, cooldownSteps } from "../../sim/abilities";
import type { AbilityKey } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import { PixelIcon } from "../icons";
import { AimRing } from "./AimRing";
import { RoundButton, RoundIcon } from "./RoundButton";
import { useIsHelpless } from "./useIsHelpless";
import { useWatched } from "./useWatched";

type CooldownProps = {
	slot: AbilityKey;
	frame: Watched<MatchFrame | null>;
};

/** How long it still takes, over the icon. */
const Cooldown = ({ slot, frame }: CooldownProps) => {
	const seconds = useWatched(frame, (shown) =>
		Math.ceil((shown?.hero.cooldowns[slot] ?? 0) / STEPS_PER_SECOND),
	);
	// The shade gets lower with every frame, which is too often to render for.
	const followCooldown = useCallback(
		(shade: HTMLElement | null) => {
			if (!shade) return;
			const place = () => {
				const hero = frame.get()?.hero;
				if (!hero) return;
				const all = cooldownSteps(abilitiesOf[hero.heroClass][slot]);
				shade.style.height = `${Math.round((hero.cooldowns[slot] / all) * 100)}%`;
			};
			place();
			return frame.watch(place);
		},
		[slot, frame],
	);
	return (
		<>
			<span ref={followCooldown} className="cooldown-shade" />
			<span className="cooldown-seconds">{seconds}</span>
		</>
	);
};

type AbilityButtonProps = {
	/** Named after the key that a computer has for it. */
	slot: AbilityKey;
	link: PhoneLink;
};

/**
 * One of the two abilities. Some work as soon as they are touched. The others
 * show their aim first, and work when the thumb lifts.
 */
export const AbilityButton = ({ slot, link }: AbilityButtonProps) => {
	const { touch, frame } = link;
	const button = touch.abilities[slot];
	const stage = useWatched(button.view, (drag) => drag?.stage ?? null);
	/** Nothing until there is a match. */
	const ability = useWatched(
		frame,
		(shown) => shown && abilitiesOf[shown.hero.heroClass][slot],
	);
	const isHelpless = useIsHelpless(frame);
	const isCooling = useWatched(
		frame,
		(shown) => shown !== null && shown.hero.cooldowns[slot] > 0,
	);
	const opensRing = ability !== null && isAimed(ability);
	const stateNow = () => {
		if (isHelpless) return "off";
		if (isCooling) return "cooling";
		if (stage === null) return "ready";
		return opensRing && stage !== "pressed" ? "away" : "pressed";
	};
	const state = stateNow();
	const icon = ability && `assets/${abilityIcons[ability]}.png`;
	return (
		<RoundButton
			label={ability ? abilityNames[ability] : "Ability"}
			size={60}
			state={state}
			className={`ability-${slot}`}
			target={button}
			around={
				icon &&
				state === "away" && (
					<AimRing
						drag={button.view}
						icon={icon}
						middle={<PixelIcon name="x" />}
						cancels
					/>
				)
			}
		>
			{icon && <RoundIcon src={icon} size={48} />}
			{state === "cooling" && <Cooldown slot={slot} frame={frame} />}
		</RoundButton>
	);
};
