import * as Phaser from "phaser";
import { STEPS_PER_SECOND } from "../../sim/simulation";
import type {
	BuildingState,
	MatchEvent,
	MatchState,
	MinionState,
	ShotState,
} from "../../sim/state";
import { BuildingView } from "../buildings/BuildingView";
import { CharacterView } from "../characters/CharacterView";
import { MinionView } from "../minions/MinionView";
import { showExplosion, showFrost } from "./EffectsView";
import { teamColors } from "./teamColors";

const ORB_RADIUS = 4;
const FIREBALL_RADIUS = 9;

/** Removes and forgets everything whose id is no longer in the match. */
const removeMissing = (
	views: Map<number, { destroy: () => void }>,
	current: readonly { id: number }[],
) => {
	const ids = new Set(current.map(({ id }) => id));
	for (const [id, view] of views) {
		if (ids.has(id)) continue;
		view.destroy();
		views.delete(id);
	}
};

type ShotView = Phaser.GameObjects.Image | Phaser.GameObjects.Arc;

/** Shots with a picture of their own. Both face right, so they only need turning to fly. */
const SHOT_TEXTURES = {
	arrow: "arrow-projectile",
	bolt: "bolt-projectile",
} as const;

/** Draws a match from its state. It decides nothing about the match. */
export class MatchView {
	private readonly scene: Phaser.Scene;
	private readonly characters = new Map<number, CharacterView>();
	private readonly minions = new Map<number, MinionView>();
	private readonly shots = new Map<number, ShotView>();
	private readonly buildings = new Map<number, BuildingView>();
	private readonly groundLayer: Phaser.GameObjects.Layer;
	private readonly characterLayer: Phaser.GameObjects.Layer;
	private readonly shotLayer: Phaser.GameObjects.Layer;
	private readonly healthBarLayer: Phaser.GameObjects.Layer;

	constructor(scene: Phaser.Scene) {
		this.scene = scene;
		this.groundLayer = scene.add.layer();
		this.characterLayer = scene.add.layer();
		this.shotLayer = scene.add.layer();
		this.healthBarLayer = scene.add.layer();
	}

	/** `bots` are the ids of the Heroes to mark as played by a bot. */
	draw(state: MatchState, bots: readonly number[] = []) {
		const now = state.step / STEPS_PER_SECOND;
		for (const hero of state.heroes) {
			this.characterOf(hero.id).draw(hero, now, bots.includes(hero.id));
		}
		for (const minion of state.minions) this.minionOf(minion).draw(minion, now);
		for (const shot of state.shots) {
			this.shotOf(shot).setPosition(shot.x, shot.y).setRotation(shot.angle);
		}
		for (const building of state.buildings) {
			this.buildingOf(building).draw(building, state);
		}
		removeMissing(this.buildings, state.buildings);
		removeMissing(this.characters, state.heroes);
		removeMissing(this.minions, state.minions);
		removeMissing(this.shots, state.shots);
	}

	/** Shows what happened in the step that ended in `state`, once. */
	play(events: readonly MatchEvent[], state: MatchState) {
		for (const event of events) {
			if (event.type === "fireball-exploded") {
				showExplosion(this.scene, this.shotLayer, event);
			}
			if (event.type === "ability-used" && event.ability === "frost") {
				const mage = state.heroes.find(({ id }) => id === event.heroId);
				if (mage) showFrost(this.scene, this.groundLayer, mage);
			}
		}
	}

	/** Keeps the camera on a Hero. */
	follow(camera: Phaser.Cameras.Scene2D.Camera, heroId: number) {
		camera.startFollow(this.characterOf(heroId).container, true);
	}

	private characterOf(id: number) {
		let character = this.characters.get(id);
		if (!character) {
			character = new CharacterView(this.scene, {
				ground: this.groundLayer,
				characters: this.characterLayer,
				healthBars: this.healthBarLayer,
			});
			this.characters.set(id, character);
		}
		return character;
	}

	private minionOf({ id, team, kind }: MinionState) {
		let minion = this.minions.get(id);
		if (!minion) {
			minion = new MinionView(this.scene, team, kind, {
				ground: this.groundLayer,
				characters: this.characterLayer,
				healthBars: this.healthBarLayer,
			});
			this.minions.set(id, minion);
		}
		return minion;
	}

	private buildingOf(building: BuildingState) {
		let view = this.buildings.get(building.id);
		if (!view) {
			view = new BuildingView(this.scene, building, {
				ground: this.groundLayer,
				characters: this.characterLayer,
				shots: this.shotLayer,
				healthBars: this.healthBarLayer,
			});
			this.buildings.set(building.id, view);
		}
		return view;
	}

	private shotOf({ id, kind, team }: ShotState) {
		let shot = this.shots.get(id);
		if (!shot) {
			shot = this.createShot(kind, team);
			this.shotLayer.add(shot);
			this.shots.set(id, shot);
		}
		return shot;
	}

	private createShot(kind: ShotState["kind"], team: ShotState["team"]): ShotView {
		const ball = (radius: number) =>
			new Phaser.GameObjects.Arc(this.scene, 0, 0, radius);
		switch (kind) {
			case "orb":
				return ball(ORB_RADIUS)
					.setFillStyle(teamColors[team])
					.setStrokeStyle(1.5, 0xffffff);
			case "fireball":
				return ball(FIREBALL_RADIUS)
					.setFillStyle(0xfef08a)
					.setStrokeStyle(5, 0xf97316);
			default:
				return this.scene.make.image({ key: SHOT_TEXTURES[kind] }, false);
		}
	}
}
