import type { ReactNode } from "react";
import { abilityNames } from "../../game/abilityNames";
import { abilityIcons, gearIconOf } from "../../game/icons";
import { ABILITY_KEYS, abilitiesOf } from "../../sim/abilities";
import { FIRST_GEAR } from "../../sim/gear";
import type { HeroClass } from "../../sim/state";
import { abilityAboutTouch } from "../abilityAbout";
import { ButtonPicture, JoystickPicture } from "./ControlPicture";
import "./loading.css";

type ControlProps = {
	picture: ReactNode;
	name: string;
	about: string;
};

const Control = ({ picture, name, about }: ControlProps) => (
	<li>
		{picture}
		<strong>{name}</strong>
		<span className="control-about">{about}</span>
	</li>
);

const button = (icon: string) => (
	<ButtonPicture>
		<img src={`assets/${icon}.png`} alt="" />
	</ButtonPicture>
);

/** How to play with two thumbs, with the buttons that the class will have. */
export const TouchControls = ({ heroClass }: { heroClass: HeroClass }) => (
	<ul>
		<Control
			picture={<JoystickPicture />}
			name="Move"
			about="Put your left thumb down anywhere on the left, then drag."
		/>
		<Control
			picture={button(gearIconOf(heroClass, "weapon", FIRST_GEAR))}
			name="Attack"
			about="Hold to keep attacking the nearest enemy. Drag to aim."
		/>
		{ABILITY_KEYS.map((key) => {
			const ability = abilitiesOf[heroClass][key];
			return (
				<Control
					key={key}
					picture={button(abilityIcons[ability])}
					name={abilityNames[ability]}
					about={abilityAboutTouch[ability]}
				/>
			);
		})}
	</ul>
);
