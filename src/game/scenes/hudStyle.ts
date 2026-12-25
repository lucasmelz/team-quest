import type * as Phaser from "phaser";
import type { Team } from "../../sim/state";

/** What the HUD writes with. */
export const HUD_FONT = '"Jersey 20"';

/** From the edges of the screen, without the frames. */
export const MARGIN = 15;
/** Between two boxes, and around their frames. */
export const GAP = 10;

/** The same colours as on the page, see `index.css`. */
export const COLORS = {
	ink: "#120b06",
	panel: "#2b1d14",
	raised: "#452e1e",
	edge: "#6b482d",
	text: "#f6ecd2",
	quiet: "#e3d3b0",
	gold: "#ffcf66",
	/** Behind an ability that is ready. */
	ready: "#5a3d17",
	noTier: "#7a5a42",
	problem: "#ff9c8a",
	white: "#ffffff",
};

/** Around the colour of a team: the light above it and the shade below. */
export const TEAM_SHADES: Record<Team, { light: number; dark: number }> = {
	blue: { light: 0x8bb8ff, dark: 0x1f4fa8 },
	red: { light: 0xff9c9c, dark: 0xa82626 },
};

/** A colour as shapes want it. */
export const toNumber = (color: string) => parseInt(color.slice(1), 16);

/** Without a `stroke`, the text has no edge. Its origin is its middle. */
export type AddText = (
	x: number,
	y: number,
	size: number,
	stroke?: number,
) => Phaser.GameObjects.Text;

/** Phaser draws a text again for every new colour, even if it is the same. */
export const setTextColor = (
	text: Phaser.GameObjects.Text,
	color: string,
) => {
	if (text.style.color !== color) text.setColor(color);
};

/** Side by side, such as a key and its name. Both have their origin on the left. */
export const placeInRow = (
	texts: readonly Phaser.GameObjects.Text[],
	left: number,
	gap: number,
) => {
	let x = Math.round(left);
	for (const text of texts) {
		text.setX(x);
		x += Math.ceil(text.width) + gap;
	}
};
