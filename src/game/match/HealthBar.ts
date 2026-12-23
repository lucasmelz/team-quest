import type * as Phaser from "phaser";
import type { Team } from "../../sim/state";
import { teamColors } from "./teamColors";

const BORDER = 1;

/** A bar in team colours that empties to the left. Its origin is its centre. */
export class HealthBar {
	readonly container: Phaser.GameObjects.Container;
	private readonly fill: Phaser.GameObjects.Rectangle;

	constructor(
		scene: Phaser.Scene,
		{ width, height }: { width: number; height: number },
	) {
		this.fill = scene.add.rectangle(-width / 2, 0, width, height).setOrigin(0, 0.5);
		this.container = scene.add.container(0, 0, [
			scene.add.rectangle(
				0,
				0,
				width + BORDER * 2,
				height + BORDER * 2,
				0x000000,
				0.75,
			),
			this.fill,
		]);
	}

	/** `share` is how much health is left, from 0 to 1. */
	draw(team: Team, share: number) {
		this.fill.setFillStyle(teamColors[team]).setScale(share, 1);
	}

	destroy() {
		this.container.destroy();
	}
}
