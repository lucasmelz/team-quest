import type * as Phaser from "phaser";
import type { Point } from "../../sim/tileGrid";

const COLORS = { gold: 0xffcf66, ink: 0x120b06 };
/** The golden corners, and the ink around them. */
const BRACKETS = { arm: 14, width: 4, edge: 3 };

export type Box = { left: number; right: number; top: number; bottom: number };

/** How far the brackets are from a Hero's position. */
export const AROUND_HERO: Box = { left: -34, right: 34, top: -34, bottom: 36 };

/** As large as the one around a Hero, with `x` and `y` right in the middle. */
export const boxAt = ({ x, y }: Point): Box => {
	const width = AROUND_HERO.right - AROUND_HERO.left;
	const height = AROUND_HERO.bottom - AROUND_HERO.top;
	return {
		left: x - width / 2,
		right: x + width / 2,
		top: y - height / 2,
		bottom: y + height / 2,
	};
};

/**
 * Four golden corners: around whoever auto-aim has chosen on a phone, and around
 * the mouse on a computer.
 */
export const drawBrackets = (
	graphics: Pick<Phaser.GameObjects.Graphics, "fillStyle" | "fillRect">,
	{ left, right, top, bottom }: Box,
) => {
	const { arm, width, edge } = BRACKETS;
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
