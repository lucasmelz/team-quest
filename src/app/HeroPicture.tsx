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

/** The first frame of the walk, from which the CSS plays the others. */
const WALKING: Motion = {
	action: "walk",
	facing: "right",
	seconds: 0,
	frame: 0,
};

const sheets = new Map(characterSheets.map((sheet) => [sheet.key, sheet]));

/**
 * Shows one frame of a sheet. How large a pixel of the art is on the page comes
 * from `--hero-pixel` in the CSS.
 */
const styleOf = (
	{ key, frameSize, columns, rows }: SpriteSheet,
	frame: number,
) => {
	const [column, row] = [frame % columns, Math.floor(frame / columns)];
	return {
		"--size": `calc(var(--hero-pixel) * ${frameSize})`,
		backgroundImage: `url("assets/${key}.png")`,
		backgroundSize: `calc(var(--size) * ${columns}) calc(var(--size) * ${rows})`,
		backgroundPosition: `calc(var(--size) * ${-column}) calc(var(--size) * ${-row})`,
	} as CSSProperties;
};

type HeroPictureProps = {
	team: Team;
	heroClass: HeroClass;
	gear?: Gear;
	/** Walks to the right, and stands still for someone who wants less motion. */
	isWalking?: boolean;
};

/** A Hero in the colour of their team, with the first gear if none is given. */
export const HeroPicture = ({
	gear = FIRST_GEAR,
	isWalking = false,
	...hero
}: HeroPictureProps) => {
	const motion = isWalking ? WALKING : STANDING;
	return (
		<span
			className={isWalking ? "hero-picture walking" : "hero-picture"}
			aria-hidden
		>
			{layerFrames(
				{ upper: motion, legs: motion },
				gearListOf(hero.heroClass, gear),
				hero,
			).map(({ name, texture, frame }) => {
				const sheet = sheets.get(texture);
				return sheet && <span key={name} style={styleOf(sheet, frame)} />;
			})}
		</span>
	);
};
