import * as Phaser from "phaser";
import { STEPS_PER_SECOND, maxHealth } from "../../sim/simulation";
import type { MatchState } from "../../sim/state";
import { HealthBar } from "../match/HealthBar";

/** The HUD is laid out in this space, then scaled to fit the window. */
const WIDTH = 960;
const HEIGHT = 540;

/** At the bottom left. The bottom right is for the minimap. */
const HEALTH = { x: 24, y: HEIGHT - 32, width: 220, height: 20 };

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
		const middle = HEALTH.x + HEALTH.width / 2;
		this.healthBar = new HealthBar(this, HEALTH);
		this.healthBar.container.setPosition(middle, HEALTH.y);
		this.healthText = this.addText(middle, HEALTH.y, 14);
		this.respawnText = this.addText(WIDTH / 2, HEIGHT / 3, 32);

		this.fitWindow();
		this.scale.on(Phaser.Scale.Events.RESIZE, this.fitWindow, this);
		this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
			this.scale.off(Phaser.Scale.Events.RESIZE, this.fitWindow, this);
		});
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

	private fitWindow() {
		const { width, height } = this.scale.gameSize;
		const zoom = Math.min(width / WIDTH, height / HEIGHT);
		this.cameras.main
			.setSize(width, height)
			.setZoom(zoom)
			.centerOn(WIDTH / 2, HEIGHT / 2);
		// Text is an image, so it needs as many pixels as it will cover.
		for (const text of [this.healthText, this.respawnText]) {
			text.setResolution(zoom);
		}
	}
}
