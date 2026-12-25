import type * as Phaser from "phaser";
import type { Rect } from "../../sim/tileGrid";
import { COLORS, toNumber } from "./hudStyle";

const BORDER = 3;

/** A box with a frame around it that has no corners, as on the page. */
export class PixelBox {
	private readonly frame: readonly Phaser.GameObjects.Rectangle[];
	private readonly inside: Phaser.GameObjects.Rectangle;

	/** The frame lies outside of the given place. */
	constructor(
		scene: Phaser.Scene,
		{ x, y, width, height }: Rect,
		border = BORDER,
	) {
		const add = (...place: [number, number, number, number]) =>
			scene.add.rectangle(...place).setOrigin(0);
		this.frame = [
			add(x - border, y, width + border * 2, height),
			add(x, y - border, width, height + border * 2),
		];
		this.inside = add(x, y, width, height);
		this.setColors(COLORS.panel, COLORS.ink);
	}

	setColors(inside: string, frame: string) {
		this.inside.setFillStyle(toNumber(inside));
		for (const part of this.frame) part.setFillStyle(toNumber(frame));
	}
}
