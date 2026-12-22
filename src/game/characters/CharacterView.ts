import type * as Phaser from "phaser";
import type { HeroState } from "../../sim/state";
import type { GearList } from "./gear";
import { facingOf, layerFrames, poseOf } from "./pose";

/** Draws one Hero of any class, from its state and its gear. */
export class CharacterView {
	readonly container: Phaser.GameObjects.Container;
	private readonly scene: Phaser.Scene;
	/** From the back to the front. Any of them can show any layer. */
	private readonly images: Phaser.GameObjects.Image[] = [];
	/** What the Hero's walking or standing looks like, and since when. */
	private loop = { name: "", since: 0 };

	constructor(scene: Phaser.Scene) {
		this.scene = scene;
		this.container = scene.add.container();
	}

	/** `now` is the time in the match, in seconds. */
	draw(hero: HeroState, gear: GearList, now: number) {
		const loop = `${hero.moving ? "walk" : "idle"}-${facingOf(hero.aim)}`;
		if (loop !== this.loop.name || now < this.loop.since) {
			this.loop = { name: loop, since: now };
		}

		const frames = layerFrames(poseOf(hero, now - this.loop.since), gear);
		while (this.images.length < frames.length) {
			const image = this.scene.make.image({}, false);
			this.images.push(image);
			this.container.add(image);
		}
		this.images.forEach((image, index) => {
			const layer = frames[index];
			image.setVisible(layer !== undefined);
			if (layer) image.setTexture(layer.texture, layer.frame);
		});

		// Characters lower on the screen stand in front.
		this.container.setPosition(hero.x, hero.y).setDepth(hero.y);
	}

	destroy() {
		this.container.destroy();
	}
}
