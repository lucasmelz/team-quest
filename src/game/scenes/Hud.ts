import * as Phaser from "phaser";
import { ABILITY_KEYS } from "../../sim/abilities";
import { GEAR_SLOTS, maxHealth } from "../../sim/gear";
import { teamScore } from "../../sim/result";
import type { MatchState, Team } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";
import { GEAR_KEYS } from "../input/gearKeys";
import { boxAt, drawBrackets } from "../match/brackets";
import { coveredText, healthText, whyHelpless } from "../match/heroTexts";
import { formatMatchTime } from "../match/matchTime";
import { teamColors } from "../match/teamColors";
import { ABILITY_BOX, AbilityBox } from "./AbilityBox";
import { GearPanel } from "./GearPanel";
import { PixelBox } from "./PixelBox";
import { COLORS, GAP, HUD_FONT, MARGIN, TEAM_SHADES } from "./hudStyle";

/** In the bottom left corner. The minimap is in the bottom right one. */
const HEALTH_BAR = { width: 225, height: 27, edge: 4 };
/** At the top, in the middle: the score of Blue, the time, the score of Red. */
const SCORE = { y: 3, height: 34, points: 44, time: 80, textSize: 27 };
/** Under the score. */
const COVERED = {
	y: 56,
	text: `${coveredText.what} ${coveredText.todo}`,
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

/** Over the match: the timer, the score, the player's own state, and the mouse. */
export class Hud extends Phaser.Scene {
	private hudData!: HudData;
	/** What is left: the light on top, the colour of the team, the shade below. */
	private health!: Record<
		"light" | "middle" | "dark",
		Phaser.GameObjects.Rectangle
	>;
	private healthText!: Phaser.GameObjects.Text;
	/** Why the player can't do anything, if so. */
	private helplessText!: Phaser.GameObjects.Text;
	private coveredText!: Phaser.GameObjects.Text;
	private abilities!: AbilityBox[];
	private gear!: GearPanel;
	private timeText!: Phaser.GameObjects.Text;
	private scoreTexts!: Record<Team, Phaser.GameObjects.Text>;
	/** In place of the browser's cursor, where the player aims. */
	private cursor!: Phaser.GameObjects.Graphics;

	constructor() {
		super("Hud");
	}

	init(data: HudData) {
		this.hudData = data;
	}

	create() {
		const { width, height } = this.scale;
		const top = height - MARGIN - HEALTH_BAR.height;
		this.addHealthBar(MARGIN, top);
		this.helplessText = this.addText(width / 2, height / 3, 40, 6);
		this.coveredText = this.addText(width / 2, COVERED.y, 21, 4).setText(
			COVERED.text,
		);

		// Side by side, above the health bar.
		this.abilities = ABILITY_KEYS.map((key, index) => {
			const place = {
				x: MARGIN + index * (ABILITY_BOX.width + GAP),
				y: top - GAP - ABILITY_BOX.height,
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

		this.addScore(width / 2);

		// The last, so that it is over everything else.
		this.cursor = this.add.graphics();
		this.input.setDefaultCursor("none");
	}

	override update() {
		this.drawCursor();
		const { step, heroes, result } = this.hudData.getState();
		this.coveredText.setVisible(!result && this.hudData.isCovered());
		this.timeText.setText(formatMatchTime(step));
		for (const team of ["blue", "red"] as const) {
			this.scoreTexts[team].setText(String(teamScore(heroes, team)));
		}

		const hero = this.findHero();
		if (!hero) return;

		this.drawHealth(hero.team, hero.health / maxHealth(hero));
		this.healthText.setText(healthText(hero));

		for (const ability of this.abilities) ability.draw(hero);
		this.gear.draw(hero, this.hudData.bases[hero.team]);
		this.helplessText.setText(whyHelpless(hero) ?? "");
	}

	private drawCursor() {
		this.cursor.clear();
		const { activePointer: pointer, isOver } = this.input;
		// Until the mouse moves over the game, nobody knows where it is.
		const isKnown = pointer.moveTime !== 0 || pointer.downTime !== 0;
		if (isOver && isKnown) drawBrackets(this.cursor, boxAt(pointer));
	}

	private addHealthBar(x: number, y: number) {
		const { width, height, edge } = HEALTH_BAR;
		new PixelBox(this, { x, y, width, height });
		const add = (fromTop: number, high: number) =>
			this.add.rectangle(x, y + fromTop, width, high).setOrigin(0);
		this.health = {
			light: add(0, edge),
			middle: add(edge, height - edge * 2),
			dark: add(height - edge, edge),
		};
		this.healthText = this.addText(x + width / 2, y + height / 2, 21, 4);
	}

	/** `share` is how much health is left, from 0 to 1. */
	private drawHealth(team: Team, share: number) {
		const { light, middle, dark } = this.health;
		light.setFillStyle(TEAM_SHADES[team].light);
		middle.setFillStyle(teamColors[team]);
		dark.setFillStyle(TEAM_SHADES[team].dark);
		for (const part of [light, middle, dark]) part.setScale(share, 1);
	}

	private addScore(middle: number) {
		const { y, height, points, time, textSize } = SCORE;
		const width = time + points * 2;
		const left = middle - width / 2;
		new PixelBox(this, { x: left, y, width, height });
		const addPoints = (team: Team, x: number) => {
			this.add
				.rectangle(x, y, points, height, TEAM_SHADES[team].dark)
				.setOrigin(0);
			return this.addText(x + points / 2, y + height / 2, textSize).setColor(
				COLORS.white,
			);
		};
		this.scoreTexts = {
			blue: addPoints("blue", left),
			red: addPoints("red", left + points + time),
		};
		this.timeText = this.addText(middle, y + height / 2, textSize);
	}

	private findHero() {
		const { getHeroId, getState } = this.hudData;
		return getState().heroes.find(({ id }) => id === getHeroId());
	}

	private addText(x: number, y: number, size: number, stroke = 0) {
		return this.add
			.text(x, y, "", {
				fontFamily: `${HUD_FONT}, system-ui, sans-serif`,
				fontSize: size,
				color: COLORS.text,
				stroke: COLORS.ink,
				strokeThickness: stroke,
			})
			.setOrigin(0.5);
	}
}
