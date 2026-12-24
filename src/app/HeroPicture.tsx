import type { CSSProperties } from "react";
import { type SpriteSheet, characterSheets } from "../game/characters/animations";
import { gearListOf } from "../game/characters/gear";
import { type Motion, layerFrames } from "../game/characters/pose";
import { FIRST_GEAR } from "../sim/gear";
import type { Gear, HeroClass, Team } from "../sim/state";

const STANDING: Motion = {
	action: "idle",
	facing: "down",
	seconds: 0,
	frame: null,
};

const sheets = new Map(characterSheets.map((sheet) => [sheet.key, sheet]));

/** Shows one frame of a sheet, with its middle in the middle of the picture. */
const styleOf = (
	{ key, frameSize, columns, rows }: SpriteSheet,
	frame: number,
	scale: number,
): CSSProperties => {
	const size = frameSize * scale;
	const [column, row] = [frame % columns, Math.floor(frame / columns)];
	return {
		width: size,
		height: size,
		margin: -size / 2,
		backgroundImage: `url("assets/${key}.png")`,
		backgroundSize: `${columns * size}px ${rows * size}px`,
		backgroundPosition: `${-column * size}px ${-row * size}px`,
	};
};

type HeroPictureProps = {
	team: Team;
	heroClass: HeroClass;
	gear?: Gear;
	/** How large a pixel of the art is on the page. */
	scale?: number;
};

/** A Hero in the colour of their team, with the first gear if none is given. */
export const HeroPicture = ({
	gear = FIRST_GEAR,
	scale = 2,
	...hero
}: HeroPictureProps) => (
	<span className="hero-picture" aria-hidden>
		{layerFrames(
			{ upper: STANDING, legs: STANDING },
			gearListOf(hero.heroClass, gear),
			hero,
		).map(({ name, texture, frame }) => {
			const sheet = sheets.get(texture);
			return sheet && <span key={name} style={styleOf(sheet, frame, scale)} />;
		})}
	</span>
);
