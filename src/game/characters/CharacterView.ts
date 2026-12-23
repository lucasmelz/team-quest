import type * as Phaser from "phaser";
import { maxHealth } from "../../sim/simulation";
import type { HeroState } from "../../sim/state";
import { HealthBar } from "../match/HealthBar";
import { teamColors } from "../match/teamColors";
import type { GearList } from "./gear";
import { facingOf, layerFrames, poseOf } from "./pose";

/** Around the feet, measured from the middle of the sprite. */
const RING = { y: 27, width: 40, height: 18 };
const HEALTH_BAR = { y: -34, width: 36, height: 4 };

type Layers = {
	characters: Phaser.GameObjects.Layer;
	/** Above every character, so that nobody covers a health bar. */
	healthBars: Phaser.GameObjects.Layer;
};

/** Draws one Hero of any class, from its state and its gear. */
export class CharacterView {
	readonly container: Phaser.GameObjects.Container;
	private readonly scene: Phaser.Scene;
	private readonly ring: Phaser.GameObjects.Ellipse;
	private readonly healthBar: HealthBar;
	/** From the back to the front. Any of them can show any layer. */
	private readonly images: Phaser.GameObjects.Image[] = [];
	/** What the Hero's walking or standing looks like, and since when. */
	private loop = { name: "", since: 0 };

	constructor(scene: Phaser.Scene, { characters, healthBars }: Layers) {
		this.scene = scene;
		this.ring = scene.add.ellipse(0, RING.y, RING.width, RING.height);
		this.container = scene.add.container(0, 0, [this.ring]);
		characters.add(this.container);
		this.healthBar = new HealthBar(scene, HEALTH_BAR);
		healthBars.add(this.healthBar.container);
	}

	/** `now` is the time in the match, in seconds. */
	draw(hero: HeroState, gear: GearList, now: number) {
		const loop = `${hero.moving ? "walk" : "idle"}-${facingOf(hero.aim)}`;
		if (loop !== this.loop.name || now < this.loop.since) {
			this.loop = { name: loop, since: now };
		}

		const pose = poseOf(hero, now - this.loop.since);
		const frames = layerFrames(pose, gear, hero.team);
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

		const color = teamColors[hero.team];
		this.ring
			.setVisible(!hero.death)
			.setFillStyle(color, 0.3)
			.setStrokeStyle(2, color);
		this.healthBar.draw(hero.team, hero.health / maxHealth(hero.heroClass));
		this.healthBar.container
			.setVisible(!hero.death)
			.setPosition(hero.x, hero.y + HEALTH_BAR.y);

		// Characters lower on the screen stand in front, and all of them in front
		// of the dead.
		this.container
			.setPosition(hero.x, hero.y)
			.setDepth(hero.death ? -1 : hero.y);
	}

	destroy() {
		this.container.destroy();
		this.healthBar.destroy();
	}
}
