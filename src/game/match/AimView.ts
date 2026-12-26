import * as Phaser from "phaser";
import { balance } from "../../sim/balance";
import { type Fighter, isBuilding } from "../../sim/combat";
import type { HeroState } from "../../sim/state";
import type { AimMarker, Aiming } from "../input/TouchInput";

const COLORS = { light: 0xffe09a, gold: 0xffcf66, ink: 0x120b06 };

/** From the middle of the Hero to where a line begins, and half its width. */
const LINE = { from: 26, side: 7, edge: 3, fill: 0.38 };

/** The four corners around whoever auto-aim has chosen. */
const BRACKETS = { arm: 14, width: 4, edge: 3 };
/** How far they are from a Hero's position, and from a minion's. */
const AROUND = {
	hero: { left: -34, right: 34, top: -34, bottom: 36 },
	minion: { left: -26, right: 26, top: -18, bottom: 36 },
};
/** Around the ground of a building, and up its walls. */
const BUILDING = { side: 6, up: 72 };

type Layers = {
	groundLayer: Phaser.GameObjects.Layer;
	healthBarLayer: Phaser.GameObjects.Layer;
};

const boxAround = (fighter: Fighter) => {
	if (isBuilding(fighter)) {
		const { x, y, width, height } = fighter.ground;
		const { side, up } = BUILDING;
		return {
			left: x - side,
			right: x + width + side,
			top: y + height - up,
			bottom: y + height + side,
		};
	}
	const { x, y } = fighter;
	const around = "heroClass" in fighter ? AROUND.hero : AROUND.minion;
	return {
		left: x + around.left,
		right: x + around.right,
		top: y + around.top,
		bottom: y + around.bottom,
	};
};

/** How the player of a phone aims: a marker on the ground, or brackets. */
export class AimView {
	/** Turned around the Hero, so everything in it points to the right. */
	private readonly marker: Phaser.GameObjects.Graphics;
	/** Above everyone, because a Tower is higher than its brackets. */
	private readonly brackets: Phaser.GameObjects.Graphics;

	constructor(scene: Phaser.Scene, { groundLayer, healthBarLayer }: Layers) {
		this.marker = new Phaser.GameObjects.Graphics(scene);
		groundLayer.add(this.marker);
		this.brackets = new Phaser.GameObjects.Graphics(scene);
		healthBarLayer.add(this.brackets);
	}

	draw(hero: HeroState, { target, marker }: Aiming) {
		this.marker.clear();
		if (marker) {
			this.marker.setPosition(hero.x, hero.y).setRotation(marker.angle);
			this.drawMarker(hero, marker);
		}
		this.brackets.clear();
		if (target) this.drawBrackets(target.fighter);
	}

	private drawMarker({ heroClass }: HeroState, { kind }: AimMarker) {
		switch (kind) {
			case "attack": {
				const { from, side, edge, fill } = LINE;
				const length = balance[heroClass].range - from;
				this.marker
					.fillStyle(COLORS.light, fill)
					.fillRect(from, -side, length, side * 2)
					.lineStyle(edge, COLORS.light)
					.strokeRect(from, -side, length, side * 2);
			}
		}
	}

	private drawBrackets(fighter: Fighter) {
		const { left, right, top, bottom } = boxAround(fighter);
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
						this.brackets.fillRect(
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
		this.brackets.fillStyle(COLORS.ink);
		drawAll(edge);
		this.brackets.fillStyle(COLORS.gold);
		drawAll(0);
	}
}
