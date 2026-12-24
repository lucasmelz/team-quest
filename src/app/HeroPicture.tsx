import type { CSSProperties } from "react";
import { type SpriteSheet, characterSheets } from "../game/characters/animations";
import { defaultGear } from "../game/characters/gear";
import { type Motion, layerFrames } from "../game/characters/pose";
import type { HeroClass, Team } from "../sim/state";

/** How large a pixel of the art is on the page. */
const SCALE = 2;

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
): CSSProperties => {
	const size = frameSize * SCALE;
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

type HeroPictureProps = { team: Team; heroClass: HeroClass };

/** A Hero as they look at the start of a match, in the colour of their team. */
export const HeroPicture = (hero: HeroPictureProps) => (
	<span className="hero-picture" aria-hidden>
		{layerFrames(
			{ upper: STANDING, legs: STANDING },
			defaultGear[hero.heroClass],
			hero,
		).map(({ name, texture, frame }) => {
			const sheet = sheets.get(texture);
			return sheet && <span key={name} style={styleOf(sheet, frame)} />;
		})}
	</span>
);
