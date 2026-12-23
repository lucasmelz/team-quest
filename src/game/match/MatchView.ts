import type * as Phaser from "phaser";
import { STEPS_PER_SECOND } from "../../sim/simulation";
import type { HeroState, MatchState } from "../../sim/state";
import { CharacterView } from "../characters/CharacterView";
import type { GearList } from "../characters/gear";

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

/** Draws a match from its state. It decides nothing about the match. */
export class MatchView {
	private readonly scene: Phaser.Scene;
	private readonly characters = new Map<number, CharacterView>();
	private readonly arrows = new Map<number, Phaser.GameObjects.Image>();
	private readonly characterLayer: Phaser.GameObjects.Layer;
	private readonly arrowLayer: Phaser.GameObjects.Layer;
	private readonly healthBarLayer: Phaser.GameObjects.Layer;

	constructor(scene: Phaser.Scene) {
		this.scene = scene;
		this.characterLayer = scene.add.layer();
		this.arrowLayer = scene.add.layer();
		this.healthBarLayer = scene.add.layer();
	}

	draw(state: MatchState, gearOf: (hero: HeroState) => GearList) {
		const now = state.step / STEPS_PER_SECOND;
		for (const hero of state.heroes) {
			this.characterOf(hero.id).draw(hero, gearOf(hero), now);
		}
		for (const { id, x, y, angle } of state.shots) {
			this.arrowOf(id).setPosition(x, y).setRotation(angle);
		}
		removeMissing(this.characters, state.heroes);
		removeMissing(this.arrows, state.shots);
	}

	/** Keeps the camera on a Hero. */
	follow(camera: Phaser.Cameras.Scene2D.Camera, heroId: number) {
		camera.startFollow(this.characterOf(heroId).container, true);
	}

	private characterOf(id: number) {
		let character = this.characters.get(id);
		if (!character) {
			character = new CharacterView(this.scene, {
				characters: this.characterLayer,
				healthBars: this.healthBarLayer,
			});
			this.characters.set(id, character);
		}
		return character;
	}

	private arrowOf(id: number) {
		let arrow = this.arrows.get(id);
		if (!arrow) {
			arrow = this.scene.make.image({ key: "arrow-projectile" }, false);
			this.arrowLayer.add(arrow);
			this.arrows.set(id, arrow);
		}
		return arrow;
	}
}
