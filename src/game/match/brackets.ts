import type * as Phaser from "phaser";
import type { Point } from "../../sim/tileGrid";

const COLORS = { gold: 0xffcf66, ink: 0x120b06 };
/** The golden corners, and the ink around them. */
const BRACKETS = { arm: 14, width: 4, edge: 3 };
/** How large those around the mouse are, next to those around a Hero. */
const MOUSE_SCALE = 0.375;
/** Smaller to match, in whole pixels. */
const MOUSE_BRACKETS: typeof BRACKETS = { arm: 5, width: 2, edge: 1 };

export type Box = { left: number; right: number; top: number; bottom: number };

/** How far the brackets are from a Hero's position. */
export const AROUND_HERO: Box = { left: -34, right: 34, top: -34, bottom: 36 };

/**
 * Smaller than the one around a Hero, with the mouse right in the middle. Its
 * sides are whole pixels, so that it keeps its size while the mouse moves.
 */
export const boxAroundMouse = ({ x, y }: Point): Box => {
	const width = Math.round(
		(AROUND_HERO.right - AROUND_HERO.left) * MOUSE_SCALE,
	);
	const height = Math.round(
		(AROUND_HERO.bottom - AROUND_HERO.top) * MOUSE_SCALE,
	);
	return {
		left: x - width / 2,
		right: x + width / 2,
		top: y - height / 2,
		bottom: y + height / 2,
	};
};

type Brush = Pick<Phaser.GameObjects.Graphics, "fillStyle" | "fillRect">;

/** Four golden corners, around whoever auto-aim has chosen on a phone. */
export const drawBrackets = (
	graphics: Brush,
	{ left, right, top, bottom }: Box,
	{ arm, width, edge } = BRACKETS,
) => {
	/** All of them, larger by `more` on every side. */
	const drawAll = (more: number) => {
		for (const [x, across] of [
			[left, 1],
			[right, -1],
		] as const) {
			for (const [y, down] of [
				[top, 1],
				[bottom, -1],
			] as const) {
				const box = (long: number, high: number) => {
					const [endX, endY] = [x + across * long, y + down * high];
					graphics.fillRect(
						Math.round(Math.min(x, endX)) - more,
						Math.round(Math.min(y, endY)) - more,
						long + more * 2,
						high + more * 2,
					);
				};
				box(arm, width);
				box(width, arm);
			}
		}
	};
	graphics.fillStyle(COLORS.ink);
	drawAll(edge);
	graphics.fillStyle(COLORS.gold);
	drawAll(0);
};

/** The same corners, but smaller, around the mouse on a computer. */
export const drawMouse = (graphics: Brush, mouse: Point) =>
	drawBrackets(graphics, boxAroundMouse(mouse), MOUSE_BRACKETS);
