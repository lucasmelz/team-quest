import * as Phaser from "phaser";
import { STEPS_PER_SECOND, maxHealth } from "../../sim/simulation";
import type { MatchState } from "../../sim/state";
import { HealthBar } from "../match/HealthBar";

/** In the bottom left corner. The minimap is in the bottom right one. */
const HEALTH_BAR = { width: 220, height: 20 };
const MARGIN = 9;

export type HudData = {
	/** The player's own Hero. */
	heroId: number;
	/** Asked before every frame. */
	getState: () => MatchState;
};

/** The player's health and respawn countdown, on top of the match. */
export class Hud extends Phaser.Scene {
	private hudData!: HudData;
	private healthBar!: HealthBar;
	private healthText!: Phaser.GameObjects.Text;
	private respawnText!: Phaser.GameObjects.Text;

	constructor() {
		super("Hud");
	}

	init(data: HudData) {
		this.hudData = data;
	}

	create() {
		const { width, height } = this.scale;
		const x = MARGIN + HEALTH_BAR.width / 2;
		const y = height - MARGIN - HEALTH_BAR.height / 2;
		this.healthBar = new HealthBar(this, HEALTH_BAR);
		this.healthBar.container.setPosition(x, y);
		this.healthText = this.addText(x, y, 16);
		this.respawnText = this.addText(width / 2, height / 3, 32);
	}

	override update() {
		const { heroId, getState } = this.hudData;
		const hero = getState().heroes.find(({ id }) => id === heroId);
		if (!hero) return;

		const full = maxHealth(hero.heroClass);
		this.healthBar.draw(hero.team, hero.health / full);
		// Rounded up, so that only the dead have none.
		this.healthText.setText(`${Math.ceil(hero.health)} / ${full}`);

		this.respawnText.setVisible(hero.death !== null);
		if (hero.death) {
			const { elapsed, duration } = hero.death;
			const seconds = Math.ceil((duration - elapsed) / STEPS_PER_SECOND);
			this.respawnText.setText(`Respawning in ${seconds}`);
		}
	}

	private addText(x: number, y: number, size: number) {
		return this.add
			.text(x, y, "", {
				fontFamily: "system-ui, sans-serif",
				fontSize: size,
				fontStyle: "bold",
				color: "#ffffff",
				stroke: "#000000",
				strokeThickness: size / 6,
			})
			.setOrigin(0.5);
	}
}
