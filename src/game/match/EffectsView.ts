import * as Phaser from "phaser";
import { balance } from "../../sim/balance";
import { hasEffect } from "../../sim/effects";
import type { Effect } from "../../sim/state";

/** The middle of the part of a character that is easy to see. */
type Place = { x: number; y: number };

/** Over the head of a stunned character, and over its health bar. */
const STARS = { count: 3, y: -47, width: 18, height: 6, turnsPerSecond: 1.2 };
/** Around a guarded one. */
const BUBBLE = { y: 4, width: 58, height: 72 };
/** At the feet of a slowed one. */
const ICE = { y: 27, width: 62, height: 30 };

const COLORS = { star: 0xfde047, bubble: 0xfbbf24, ice: 0x7dd3fc };

/** Makes a slowed character look frozen. */
export const SLOWED_TINT = 0x66c2ff;

type Layers = {
	ground: Phaser.GameObjects.Layer;
	/** Above every character, so that nobody covers what is wrong with another. */
	above: Phaser.GameObjects.Layer;
};

/** Shows what a Hero or minion suffers or enjoys, from its state. */
export class EffectsView {
	private readonly stars: Phaser.GameObjects.Star[];
	private readonly bubble: Phaser.GameObjects.Ellipse;
	private readonly ice: Phaser.GameObjects.Ellipse;

	constructor(scene: Phaser.Scene, { ground, above }: Layers) {
		this.stars = Array.from({ length: STARS.count }, () =>
			new Phaser.GameObjects.Star(scene, 0, 0, 5, 3, 7, COLORS.star)
				.setStrokeStyle(1, 0x713f12)
				.setVisible(false),
		);
		this.bubble = new Phaser.GameObjects.Ellipse(
			scene,
			0,
			0,
			BUBBLE.width,
			BUBBLE.height,
		).setVisible(false);
		this.ice = new Phaser.GameObjects.Ellipse(scene, 0, 0, ICE.width, ICE.height)
			.setFillStyle(COLORS.ice, 0.75)
			.setStrokeStyle(2, 0xffffff)
			.setVisible(false);
		ground.add(this.ice);
		above.add([this.bubble, ...this.stars]);
	}

	/** `now` is the time in the match, in seconds. */
	draw(owner: Place & { effects: readonly Effect[] }, now: number) {
		const { x, y } = owner;
		const isStunned = hasEffect(owner, "stun");
		this.stars.forEach((star, index) => {
			const turn = now * STARS.turnsPerSecond + index / STARS.count;
			const angle = turn * Math.PI * 2;
			star
				.setVisible(isStunned)
				.setPosition(
					x + Math.cos(angle) * STARS.width,
					y + STARS.y + Math.sin(angle) * STARS.height,
				)
				// The ones at the back look further away.
				.setScale(1 + Math.sin(angle) * 0.25);
		});

		const pulse = Math.sin(now * 8);
		this.bubble
			.setVisible(hasEffect(owner, "damage-reduction"))
			.setPosition(x, y + BUBBLE.y)
			.setFillStyle(COLORS.bubble, 0.35 + pulse * 0.05)
			.setStrokeStyle(3, COLORS.star, 0.85 + pulse * 0.15);
		this.ice.setVisible(hasEffect(owner, "slow")).setPosition(x, y + ICE.y);
	}

	destroy() {
		for (const part of [...this.stars, this.bubble, this.ice]) part.destroy();
	}
}

/** A circle that grows to `radius` and fades, over an area that was hit. */
const burst = (
	scene: Phaser.Scene,
	layer: Phaser.GameObjects.Layer,
	{ x, y }: Place,
	{ radius, fill, edge, ms }: { radius: number; fill: number; edge: number; ms: number },
) => {
	const circle = new Phaser.GameObjects.Arc(scene, x, y, radius)
		.setFillStyle(fill, 0.5)
		.setStrokeStyle(4, edge, 0.9)
		.setScale(0.2);
	layer.add(circle);
	// It has its full size for most of the time, to show who was in reach.
	scene.tweens.add({
		targets: circle,
		scale: 1,
		duration: ms * 0.3,
		ease: "Cubic.Out",
	});
	scene.tweens.add({
		targets: circle,
		alpha: 0,
		delay: ms * 0.3,
		duration: ms * 0.7,
		onComplete: () => circle.destroy(),
	});
};

export const showExplosion = (
	scene: Phaser.Scene,
	layer: Phaser.GameObjects.Layer,
	place: Place,
) => {
	const { radius } = balance.mage.fireball;
	burst(scene, layer, place, { radius, fill: 0xf97316, edge: 0xfde047, ms: 500 });
	burst(scene, layer, place, {
		radius: radius / 2,
		fill: 0xfef08a,
		edge: 0xffffff,
		ms: 300,
	});
};

export const showFrost = (
	scene: Phaser.Scene,
	layer: Phaser.GameObjects.Layer,
	{ x, y }: Place,
) => {
	const { radius } = balance.mage.frost;
	const onGround = { x, y: y + ICE.y };
	burst(scene, layer, onGround, { radius, fill: 0x7dd3fc, edge: 0xffffff, ms: 700 });
};
