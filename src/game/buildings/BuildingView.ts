import * as Phaser from "phaser";
import {
	TOWER_ATTACK_STEPS,
	buildingMaxHealth,
	isProtected,
} from "../../sim/buildings";
import { STEPS_PER_SECOND } from "../../sim/simulation";
import type { BuildingState, MatchState } from "../../sim/state";
import { HealthBar } from "../match/HealthBar";
import { teamColors } from "../match/teamColors";
import { SHADOW, buildingArt } from "./buildingArt";

/** Low enough on the walls to be on the screen of whoever fights there. */
const HEALTH_BAR = { width: 80, height: 6, aboveGround: 84 };
/** Where a Tower's beam comes from: the edge of its roof. */
const BEAM_HEIGHT = 112;
/** Around the feet of the target, like a Hero's own ring but larger. */
const TARGET_RING = { y: 26, width: 54, height: 26 };
/** How much of the time between two attacks the flash of one takes. */
const FLASH_TIME = 0.25;
/** The dome over a protected Core. */
const DOME = { width: 164, height: 262, belowGround: 16 };

type Layers = {
	/** On the ground, under every character. */
	ground: Phaser.GameObjects.Layer;
	characters: Phaser.GameObjects.Layer;
	shots: Phaser.GameObjects.Layer;
	/** Above every character, so that nobody covers a health bar. */
	healthBars: Phaser.GameObjects.Layer;
};

/** Draws one Tower or Core, and whom it attacks, from its state. */
export class BuildingView {
	private readonly image: Phaser.GameObjects.Image;
	private readonly dome: Phaser.GameObjects.Ellipse;
	private readonly ring: Phaser.GameObjects.Ellipse;
	private readonly beam: Phaser.GameObjects.Graphics;
	private readonly healthBar: HealthBar;

	constructor(scene: Phaser.Scene, building: BuildingState, layers: Layers) {
		const { key } = buildingArt(building.kind, building.team, false);
		const color = teamColors[building.team];
		this.image = scene.make.image({ key }, false).setOrigin(0.5, 1);
		this.dome = new Phaser.GameObjects.Ellipse(
			scene,
			0,
			0,
			DOME.width,
			DOME.height,
			color,
		).setStrokeStyle(3, 0xffffff);
		layers.characters.add([this.image, this.dome]);
		this.ring = new Phaser.GameObjects.Ellipse(
			scene,
			0,
			0,
			TARGET_RING.width,
			TARGET_RING.height,
		).setStrokeStyle(3, color);
		layers.ground.add(this.ring);
		this.beam = new Phaser.GameObjects.Graphics(scene);
		layers.shots.add(this.beam);
		this.healthBar = new HealthBar(scene, HEALTH_BAR);
		layers.healthBars.add(this.healthBar.container);
	}

	draw(building: BuildingState, state: MatchState) {
		const { kind, team, ground, health } = building;
		const x = ground.x + ground.width / 2;
		const bottom = ground.y + ground.height;
		// Characters are sorted by their position, 32 px above their feet.
		const depth = bottom - 32;
		const fallen = health <= 0;

		this.image
			.setTexture(buildingArt(kind, team, fallen).key)
			.setPosition(x, bottom + SHADOW)
			.setDepth(depth);
		this.healthBar.draw(team, health / buildingMaxHealth(kind));
		this.healthBar.container
			.setVisible(!fallen)
			.setPosition(x, bottom - HEALTH_BAR.aboveGround);

		const isSafe = isProtected(building, state.buildings);
		// It breathes slowly, so that it looks like magic and not like glass.
		const breath = Math.sin((state.step / STEPS_PER_SECOND) * 2);
		this.dome
			.setVisible(isSafe)
			.setPosition(x, bottom + DOME.belowGround - DOME.height / 2)
			.setDepth(depth)
			.setFillStyle(teamColors[team], 0.24 + breath * 0.05)
			.setStrokeStyle(3, 0xffffff, 0.6 + breath * 0.15);

		this.drawTarget(building, state, { x, y: bottom - BEAM_HEIGHT });
	}

	/** A line to the target, which flashes with each attack, and a ring there. */
	private drawTarget(
		{ target, team, cooldown }: BuildingState,
		{ heroes, minions }: MatchState,
		from: { x: number; y: number },
	) {
		this.beam.clear();
		const unit =
			target && [...heroes, ...minions].find(({ id }) => id === target.id);
		this.ring.setVisible(Boolean(unit));
		if (!unit) return;

		this.ring.setPosition(unit.x, unit.y + TARGET_RING.y);
		const sinceAttack = 1 - cooldown / TOWER_ATTACK_STEPS;
		const flash = Math.max(1 - sinceAttack / FLASH_TIME, 0);
		const line = (width: number, color: number, alpha: number) =>
			this.beam
				.lineStyle(width, color, alpha)
				.lineBetween(from.x, from.y, unit.x, unit.y);
		line(3 + flash * 7, teamColors[team], 0.8 + flash * 0.2);
		if (flash > 0) line(1 + flash * 3, 0xffffff, flash);
	}

	destroy() {
		for (const part of [this.image, this.dome, this.ring, this.beam]) {
			part.destroy();
		}
		this.healthBar.destroy();
	}
}
