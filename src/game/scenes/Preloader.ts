import { Scene } from "phaser";
import { characterSheets } from "../characters/animations";

/** Loads the art and shows how far along it is. */
export class Preloader extends Scene {
	constructor() {
		super("Preloader");
	}

	init() {
		// Boot loaded this image, so it can be shown already.
		this.add.image(512, 384, "background");

		// The outline of the bar, and the bar itself, which grows to 464 px.
		this.add.rectangle(512, 384, 468, 32).setStrokeStyle(1, 0xffffff);
		const bar = this.add.rectangle(512 - 230, 384, 4, 28, 0xffffff);
		this.load.on("progress", (progress: number) => {
			bar.width = 4 + 460 * progress;
		});
	}

	preload() {
		this.load.setPath("assets");
		this.load.image("grass", "LPC Base Assets/tiles/grass.png");
		this.load.tilemapTiledJSON("map", "map.json");
		this.load.image("arrow-projectile", "lpc/arrow/arrow-facing-right.png");
		for (const { key, frameSize } of characterSheets) {
			this.load.spritesheet(key, `${key}.png`, {
				frameWidth: frameSize,
				frameHeight: frameSize,
			});
		}
	}

	create() {
		this.scene.start("Practice");
	}
}
