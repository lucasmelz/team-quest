import * as Phaser from "phaser";
import { ABILITY_KEYS } from "../../sim/abilities";
import { hasEffect } from "../../sim/effects";
import { GEAR_SLOTS, maxHealth } from "../../sim/gear";
import { STEPS_PER_SECOND } from "../../sim/simulation";
import { teamScore } from "../../sim/result";
import type { HeroState, MatchState, Team } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";
import { GEAR_KEYS } from "../input/gearKeys";
import { HealthBar } from "../match/HealthBar";
import { formatMatchTime } from "../match/matchTime";
import { teamColors } from "../match/teamColors";
import { ABILITY_BOX, AbilityBox } from "./AbilityBox";
import { GearPanel } from "./GearPanel";

/** In the bottom left corner. The minimap is in the bottom right one. */
const HEALTH_BAR = { width: 220, height: 20 };
const MARGIN = 9;
/** At the top, in the middle: the score of Blue, the time, the score of Red. */
const SCORE = { width: 176, height: 34, pointsFromMiddle: 62 };
/** Under the score. */
const COVERED = {
	y: 62,
	text: "A bot is playing for you. Move or attack to take over.",
};

export type HudData = {
	/** Both are asked before every frame. This one is the player's own Hero. */
	getHeroId: () => number;
	getState: () => MatchState;
	/** Whether a bot plays that Hero now, because the player is away. */
	isCovered: () => boolean;
	/** Where each team can buy gear. */
	bases: Record<Team, Rect>;
};

/** Over the match: the timer, the score, and the player's own state. */
export class Hud extends Phaser.Scene {
	private hudData!: HudData;
	private healthBar!: HealthBar;
	private healthText!: Phaser.GameObjects.Text;
	/** Why the player can't do anything, if so. */
	private helplessText!: Phaser.GameObjects.Text;
	private coveredText!: Phaser.GameObjects.Text;
	private abilities!: AbilityBox[];
	private gear!: GearPanel;
	private timeText!: Phaser.GameObjects.Text;
	private scoreTexts!: Record<Team, Phaser.GameObjects.Text>;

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
		this.helplessText = this.addText(width / 2, height / 3, 32);
		this.coveredText = this.addText(width / 2, COVERED.y, 20).setText(
			COVERED.text,
		);

		// Side by side, above the health bar.
		this.abilities = ABILITY_KEYS.map((key, index) => {
			const place = {
				x: MARGIN + ABILITY_BOX.width / 2 + index * (ABILITY_BOX.width + MARGIN),
				y: y - HEALTH_BAR.height / 2 - MARGIN - ABILITY_BOX.height / 2,
			};
			return new AbilityBox(this, key, place, (...at) => this.addText(...at));
		});

		this.gear = new GearPanel(
			this,
			{ x: width / 2, bottom: height - MARGIN },
			(...at) => this.addText(...at),
		);
		for (const slot of GEAR_SLOTS) {
			// The match hears the same key, and buys if it can.
			const key = this.input.keyboard?.addKey(GEAR_KEYS[slot].code);
			key?.on(Phaser.Input.Keyboard.Events.DOWN, () => {
				const hero = this.findHero();
				if (hero) this.gear.answer(hero, slot, this.hudData.bases[hero.team]);
			});
		}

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
		const addScore = (team: Team, side: -1 | 1) =>
			this.addText(middle.x + SCORE.pointsFromMiddle * side, middle.y, 22)
				// Lighter than the team's colour, to be easy to read.
				.setTint(0xffffff, 0xffffff, teamColors[team], teamColors[team]);
		this.scoreTexts = { blue: addScore("blue", -1), red: addScore("red", 1) };
	}

	override update() {
		const { step, heroes, result } = this.hudData.getState();
		this.coveredText.setVisible(!result && this.hudData.isCovered());
		this.timeText.setText(formatMatchTime(step));
		for (const team of ["blue", "red"] as const) {
			this.scoreTexts[team].setText(String(teamScore(heroes, team)));
		}

		const hero = this.findHero();
		if (!hero) return;

		const full = maxHealth(hero);
		this.healthBar.draw(hero.team, hero.health / full);
		// Rounded up, so that only the dead have none.
		this.healthText.setText(`${Math.ceil(hero.health)} / ${full}`);

		for (const ability of this.abilities) ability.draw(hero);
		this.gear.draw(hero, this.hudData.bases[hero.team]);
		this.helplessText.setText(this.whyHelpless(hero));
	}

	private findHero() {
		const { getHeroId, getState } = this.hudData;
		return getState().heroes.find(({ id }) => id === getHeroId());
	}

	private whyHelpless(hero: HeroState) {
		if (hero.death) {
			const { elapsed, duration } = hero.death;
			const seconds = Math.ceil((duration - elapsed) / STEPS_PER_SECOND);
			return `Respawning in ${seconds}`;
		}
		return hasEffect(hero, "stun") ? "Stunned" : "";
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
