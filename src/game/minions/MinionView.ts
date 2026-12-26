import type * as Phaser from "phaser";
import { hasEffect } from "../../sim/effects";
import { minionMaxHealth } from "../../sim/minions";
import type { MinionKind, MinionState, Team } from "../../sim/state";
import { EffectsView, SLOWED_TINT } from "../match/EffectsView";
import { HealthBar } from "../match/HealthBar";
import { HitView } from "../match/HitView";
import { minionPose } from "./minionPose";
import { minionSheet } from "./minionSheets";

/** Where the lower edge of the image is, below the minion's position. */
const FEET = 32;
const HEALTH_BAR = { width: 24, height: 3, gap: 4 };
/** How long a killed minion takes to fade, in milliseconds. */
const DEATH_MS = 200;

type Layers = {
	ground: Phaser.GameObjects.Layer;
	characters: Phaser.GameObjects.Layer;
	/** Above every character, so that nobody covers a health bar. */
	healthBars: Phaser.GameObjects.Layer;
};

/** Draws one minion from its state. */
export class MinionView {
	private readonly scene: Phaser.Scene;
	private readonly characters: Phaser.GameObjects.Layer;
	private readonly image: Phaser.GameObjects.Image;
	private readonly healthBar: HealthBar;
	private readonly effects: EffectsView;
	private readonly hitView: HitView;
	private readonly healthBarY: number;

	constructor(
		scene: Phaser.Scene,
		team: Team,
		kind: MinionKind,
		{ ground, characters, healthBars }: Layers,
	) {
		this.scene = scene;
		this.characters = characters;
		const { key, frameHeight } = minionSheet(kind, team);
		this.image = scene.make.image({ key }, false).setOrigin(0.5, 1);
		this.hitView = new HitView(scene);
		// The border first, so that it is behind the image at the same depth.
		characters.add([this.hitView.border, this.image]);
		this.healthBar = new HealthBar(scene, HEALTH_BAR);
		healthBars.add(this.healthBar.container);
		this.effects = new EffectsView(scene, { ground, above: healthBars });
		this.healthBarY = FEET - frameHeight - HEALTH_BAR.gap;
	}

	/** Shows that the minion was hit just now. */
	hit() {
		this.hitView.hit();
	}

	/**
	 * Leaves a white copy that fades where the minion was drawn last. The dead are
	 * gone from the match at once, so nobody would see their last hit without it.
	 */
	die() {
		const { x, y, depth, texture, frame } = this.image;
		const copy = this.scene.make
			.image({ key: texture.key, frame: frame.name }, false)
			.setOrigin(0.5, 1)
			.setPosition(x, y)
			.setDepth(depth)
			.setTintFill(0xffffff);
		this.characters.add(copy);
		this.scene.tweens.add({
			targets: copy,
			alpha: 0,
			duration: DEATH_MS,
			onComplete: () => copy.destroy(),
		});
	}

	/** `now` is the time in the match, in seconds. */
	draw(minion: MinionState, now: number) {
		const { frame, x, y } = minionPose(minion, now);
		this.image
			.setFrame(frame)
			.setPosition(minion.x + x, minion.y + y + FEET)
			// Like the characters': the lower on the screen, the further in front.
			.setDepth(minion.y);
		if (hasEffect(minion, "slow")) this.image.setTint(SLOWED_TINT);
		else this.image.clearTint();
		this.hitView.draw([this.image]);
		this.hitView.border.setDepth(minion.y);
		this.effects.draw(minion, now);
		this.healthBar.draw(minion.team, minion.health / minionMaxHealth(minion));
		this.healthBar.container.setPosition(minion.x, minion.y + this.healthBarY);
	}

	destroy() {
		this.image.destroy();
		this.hitView.destroy();
		this.healthBar.destroy();
		this.effects.destroy();
	}
}
