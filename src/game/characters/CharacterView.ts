import type * as Phaser from "phaser";
import { hasEffect } from "../../sim/effects";
import { maxHealth } from "../../sim/gear";
import type { HeroState } from "../../sim/state";
import { EffectsView, SLOWED_TINT } from "../match/EffectsView";
import { HealthBar } from "../match/HealthBar";
import { HitView } from "../match/HitView";
import { teamColors } from "../match/teamColors";
import { gearListOf } from "./gear";
import { type LayerFrame, facingOf, layerFrames, poseOf, rollAngle } from "./pose";

/** Around the feet, measured from the middle of the sprite. */
const RING = { y: 27, width: 40, height: 18 };
const HEALTH_BAR = { y: -34, width: 36, height: 4 };
/** Above the health bar, for a Hero that a bot plays. */
const BOT_LABEL = { y: -43, size: 10 };

/** The copies that a dashing Hero leaves behind. */
const TRAIL = { every: 22, alpha: 0.55, ms: 300, charge: 0xfdba74, roll: 0xffffff };

type Layers = {
	ground: Phaser.GameObjects.Layer;
	characters: Phaser.GameObjects.Layer;
	/** Above every character, so that nobody covers a health bar. */
	healthBars: Phaser.GameObjects.Layer;
};

/** Draws one Hero of any class, from its state. */
export class CharacterView {
	readonly container: Phaser.GameObjects.Container;
	private readonly scene: Phaser.Scene;
	private readonly ring: Phaser.GameObjects.Ellipse;
	private readonly healthBar: HealthBar;
	private readonly botLabel: Phaser.GameObjects.Text;
	private readonly effects: EffectsView;
	private readonly hitView: HitView;
	private readonly characters: Phaser.GameObjects.Layer;
	/** Where the last copy of a dashing Hero was left. */
	private lastCopy: { x: number; y: number } | null = null;
	/** From the back to the front. Any of them can show any layer. */
	private readonly images: Phaser.GameObjects.Image[] = [];
	/** What the Hero's walking or standing looks like, and since when. */
	private loop = { name: "", since: 0 };

	constructor(scene: Phaser.Scene, { ground, characters, healthBars }: Layers) {
		this.scene = scene;
		this.ring = scene.add.ellipse(0, RING.y, RING.width, RING.height);
		this.hitView = new HitView(scene);
		this.container = scene.add.container(0, 0, [this.ring, this.hitView.border]);
		this.characters = characters;
		characters.add(this.container);
		this.healthBar = new HealthBar(scene, HEALTH_BAR);
		healthBars.add(this.healthBar.container);
		this.botLabel = scene.add
			.text(0, 0, "Bot", {
				fontFamily: "system-ui, sans-serif",
				fontSize: BOT_LABEL.size,
				fontStyle: "bold",
				color: "#ffffff",
				stroke: "#000000",
				strokeThickness: 3,
				// The game is mostly shown larger than it is.
				resolution: 3,
			})
			.setOrigin(0.5);
		healthBars.add(this.botLabel);
		this.effects = new EffectsView(scene, { ground, above: healthBars });
	}

	/** Shows that the Hero was hit just now. */
	hit() {
		this.hitView.hit();
	}

	/** `now` is the time in the match, in seconds. */
	draw(hero: HeroState, now: number, isBot: boolean) {
		const loop = `${hero.moving ? "walk" : "idle"}-${facingOf(hero.aim)}`;
		if (loop !== this.loop.name || now < this.loop.since) {
			this.loop = { name: loop, since: now };
		}

		const pose = poseOf(hero, now - this.loop.since);
		const frames = layerFrames(pose, gearListOf(hero.heroClass, hero.gear), hero);
		while (this.images.length < frames.length) {
			const image = this.scene.make.image({}, false);
			this.images.push(image);
			this.container.add(image);
		}
		const isSlowed = hasEffect(hero, "slow");
		const rotation = rollAngle(hero);
		this.images.forEach((image, index) => {
			const layer = frames[index];
			image.setVisible(layer !== undefined).setRotation(rotation);
			if (layer) image.setTexture(layer.texture, layer.frame);
			if (isSlowed) image.setTint(SLOWED_TINT);
			else image.clearTint();
		});
		this.hitView.draw(this.images);
		this.leaveTrail(hero, frames, rotation);
		this.effects.draw(hero, now);

		const color = teamColors[hero.team];
		this.ring
			.setVisible(!hero.death)
			.setFillStyle(color, 0.3)
			.setStrokeStyle(2, color);
		this.healthBar.draw(hero.team, hero.health / maxHealth(hero));
		this.healthBar.container
			.setVisible(!hero.death)
			.setPosition(hero.x, hero.y + HEALTH_BAR.y);
		this.botLabel
			.setVisible(isBot && !hero.death)
			.setPosition(hero.x, hero.y + BOT_LABEL.y);

		// Characters lower on the screen stand in front, and all of them in front
		// of the dead.
		this.container
			.setPosition(hero.x, hero.y)
			.setDepth(hero.death ? -1 : hero.y);
	}

	/** A dash is so short that it needs a trail to be seen. */
	private leaveTrail(
		{ x, y, dash }: HeroState,
		frames: readonly LayerFrame[],
		rotation: number,
	) {
		if (!dash) {
			this.lastCopy = null;
			return;
		}
		const last = this.lastCopy;
		if (last && Math.hypot(x - last.x, y - last.y) < TRAIL.every) return;
		this.lastCopy = { x, y };
		const copy = this.scene.add
			.container(
				x,
				y,
				frames.map(({ texture, frame }) =>
					this.scene.make
						.image({ key: texture, frame }, false)
						.setRotation(rotation)
						.setTintFill(TRAIL[dash.ability]),
				),
			)
			.setAlpha(TRAIL.alpha)
			// Behind the Hero, and in front of the dead.
			.setDepth(y - 1);
		this.characters.add(copy);
		this.scene.tweens.add({
			targets: copy,
			alpha: 0,
			duration: TRAIL.ms,
			onComplete: () => copy.destroy(),
		});
	}

	destroy() {
		this.container.destroy();
		this.healthBar.destroy();
		this.botLabel.destroy();
		this.effects.destroy();
	}
}
