import { Scene } from "phaser";
import type { TiledMap } from "../../sim/tiledMap";
import { allBuildingArt } from "../buildings/buildingArt";
import { characterSheets } from "../characters/animations";
import { minionSheets } from "../minions/minionSheets";
import { SOUND_NAMES, soundKey } from "../sound/sounds";
import { MATCH_SCENE } from "./MatchScene";
import { IMAGE_FILES, MAP_FILE } from "./matchFiles";

/** Loads the art and the sounds, and shows how far along it is. */
export class Preloader extends Scene {
	constructor() {
		super("Preloader");
	}

	init() {
		const { centerX, centerY } = this.cameras.main;
		// Boot loaded this image, so it can be shown already.
		this.add.image(centerX, centerY, "background");

		// The outline of the bar, and the bar itself, which grows to 464 px.
		this.add.rectangle(centerX, centerY, 468, 32).setStrokeStyle(1, 0xffffff);
		const bar = this.add.rectangle(centerX - 230, centerY, 4, 28, 0xffffff);
		this.load.on("progress", (progress: number) => {
			bar.width = 4 + 460 * progress;
		});
	}

	preload() {
		this.load.setPath("assets");
		// The map says which tile images it needs, relative to its own folder.
		this.load.once(
			"filecomplete-tilemapJSON-map",
			(_key: string, _type: string, map: TiledMap) => {
				for (const { name, image } of map.tilesets) this.load.image(name, image);
			},
		);
		this.load.tilemapTiledJSON("map", MAP_FILE);
		for (const [key, file] of Object.entries(IMAGE_FILES)) {
			this.load.image(key, file);
		}
		for (const { key } of allBuildingArt) this.load.image(key, `${key}.png`);
		for (const { key, frameSize } of characterSheets) {
			this.load.spritesheet(key, `${key}.png`, {
				frameWidth: frameSize,
				frameHeight: frameSize,
			});
		}
		for (const { key, frameWidth, frameHeight } of minionSheets) {
			this.load.spritesheet(key, `${key}.png`, { frameWidth, frameHeight });
		}
		// One that doesn't load is left out of the match.
		for (const key of SOUND_NAMES.map(soundKey)) {
			this.load.audio(key, `${key}.wav`);
		}
	}

	create() {
		this.scene.start(MATCH_SCENE);
	}
}
