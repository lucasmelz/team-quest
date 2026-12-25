import * as Phaser from "phaser";
import type { TiledMap } from "../../sim/tiledMap";
import { allBuildingArt } from "../buildings/buildingArt";
import { characterSheets } from "../characters/animations";
import { allIcons } from "../icons";
import { minionSheets } from "../minions/minionSheets";
import { SOUND_FILES, soundKey } from "../sound/sounds";
import { MATCH_SCENE } from "./MatchScene";
import { IMAGE_FILES, MAP_FILE } from "./matchFiles";

/** What the HUD writes with. */
export const HUD_FONT = '"Jersey 20"';

/** Loads the art and the sounds. The page shows how far along it is. */
export class Preloader extends Phaser.Scene {
	/** Phaser would draw text in another font if this one weren't there yet. */
	private font!: Promise<unknown>;

	constructor(private readonly onProgress: (share: number) => void) {
		super("Preloader");
	}

	init() {
		this.font = document.fonts
			.load(`16px ${HUD_FONT}`)
			// The HUD is still readable without it.
			.catch((error: unknown) => console.error(error));
		this.load.on(Phaser.Loader.Events.PROGRESS, this.onProgress);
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
		for (const key of allIcons) this.load.image(key, `${key}.png`);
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
		for (const key of SOUND_FILES.map(soundKey)) {
			this.load.audio(key, `${key}.wav`);
		}
	}

	create() {
		let isClosed = false;
		this.events.once(Phaser.Scenes.Events.DESTROY, () => {
			isClosed = true;
		});
		void this.font.then(() => {
			// The player may have left in the meantime.
			if (!isClosed) this.scene.start(MATCH_SCENE);
		});
	}
}
