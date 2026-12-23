import type * as Phaser from "phaser";
import { hasEffect } from "../../sim/effects";
import { minionMaxHealth } from "../../sim/minions";
import type { MinionKind, MinionState, Team } from "../../sim/state";
import { EffectsView, SLOWED_TINT } from "../match/EffectsView";
import { HealthBar } from "../match/HealthBar";
import { minionPose } from "./minionPose";
import { minionSheet } from "./minionSheets";

/** Where the lower edge of the image is, below the minion's position. */
const FEET = 32;
const HEALTH_BAR = { width: 24, height: 3, gap: 4 };

type Layers = {
	ground: Phaser.GameObjects.Layer;
	characters: Phaser.GameObjects.Layer;
	/** Above every character, so that nobody covers a health bar. */
	healthBars: Phaser.GameObjects.Layer;
};

/** Draws one minion from its state. */
export class MinionView {
	private readonly image: Phaser.GameObjects.Image;
	private readonly healthBar: HealthBar;
	private readonly effects: EffectsView;
	private readonly healthBarY: number;

	constructor(
		scene: Phaser.Scene,
		team: Team,
		kind: MinionKind,
		{ ground, characters, healthBars }: Layers,
	) {
		const { key, frameHeight } = minionSheet(kind, team);
		this.image = scene.make.image({ key }, false).setOrigin(0.5, 1);
		characters.add(this.image);
		this.healthBar = new HealthBar(scene, HEALTH_BAR);
		healthBars.add(this.healthBar.container);
		this.effects = new EffectsView(scene, { ground, above: healthBars });
		this.healthBarY = FEET - frameHeight - HEALTH_BAR.gap;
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
		this.effects.draw(minion, now);
		this.healthBar.draw(minion.team, minion.health / minionMaxHealth(minion));
		this.healthBar.container.setPosition(minion.x, minion.y + this.healthBarY);
	}

	destroy() {
		this.image.destroy();
		this.healthBar.destroy();
		this.effects.destroy();
	}
}
