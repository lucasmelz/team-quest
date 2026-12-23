import * as Phaser from "phaser";
import { STEPS_PER_SECOND, maxHealth } from "../../sim/simulation";
import { teamKills } from "../../sim/result";
import type { MatchState, Team } from "../../sim/state";
import { HealthBar } from "../match/HealthBar";
import { formatMatchTime } from "../match/matchTime";
import { teamColors } from "../match/teamColors";

/** In the bottom left corner. The minimap is in the bottom right one. */
const HEALTH_BAR = { width: 220, height: 20 };
const MARGIN = 9;
/** At the top, in the middle: the kills of Blue, the time, the kills of Red. */
const SCORE = { width: 176, height: 34, killsFromMiddle: 62 };

export type HudData = {
	/** The player's own Hero. */
	heroId: number;
	/** Asked before every frame. */
	getState: () => MatchState;
};

/** The timer, the kill score and the player's own health, over the match. */
export class Hud extends Phaser.Scene {
	private hudData!: HudData;
	private healthBar!: HealthBar;
	private healthText!: Phaser.GameObjects.Text;
	private respawnText!: Phaser.GameObjects.Text;
	private timeText!: Phaser.GameObjects.Text;
	private killTexts!: Record<Team, Phaser.GameObjects.Text>;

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

		const middle = { x: width / 2, y: SCORE.height / 2 };
		this.add.rectangle(
			middle.x,
			middle.y,
			SCORE.width,
			SCORE.height,
			0x000000,
			0.6,
		);
		this.timeText = this.addText(middle.x, middle.y, 20);
		const addKills = (team: Team, side: -1 | 1) =>
			this.addText(middle.x + SCORE.killsFromMiddle * side, middle.y, 22)
				// Lighter than the team's colour, to be easy to read.
				.setTint(0xffffff, 0xffffff, teamColors[team], teamColors[team]);
		this.killTexts = { blue: addKills("blue", -1), red: addKills("red", 1) };
	}

	override update() {
		const { heroId, getState } = this.hudData;
		const { step, heroes } = getState();
		this.timeText.setText(formatMatchTime(step));
		for (const team of ["blue", "red"] as const) {
			this.killTexts[team].setText(String(teamKills(heroes, team)));
		}

		const hero = heroes.find(({ id }) => id === heroId);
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
