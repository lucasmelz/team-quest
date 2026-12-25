import * as Phaser from "phaser";
import type {
	HeroState,
	MatchEvent,
	MatchResult,
	MatchState,
} from "../../sim/state";
import {
	COLLISION_LAYER,
	type TiledMap,
	laneMapFromTiled,
} from "../../sim/tiledMap";
import { DeviceInput } from "../input/DeviceInput";
import { MatchView } from "../match/MatchView";
import { SoundPlayer } from "../sound/SoundPlayer";
import type { HudData } from "./Hud";
import type { MinimapData } from "./Minimap";

/** The key of whichever match the game was opened for. */
export const MATCH_SCENE = "Match";

/** How long everyone sees the Core fall before the results cover it, in ms. */
const RESULTS_DELAY = 1500;

/** Everything that the results screen shows. */
export type EndedMatch = {
	result: MatchResult;
	heroes: readonly HeroState[];
	/** The player's own Hero. */
	playerId: number;
};

/** What a game tells the page until there is something to see. */
export type LoadingOptions = {
	/** How much has loaded, from 0 to 1. It can also go down. */
	onProgress: (share: number) => void;
	/** Told once, when the match has drawn its first frame. */
	onReady: () => void;
};

/** The map and everything on it, wherever the match itself runs. */
export abstract class MatchScene extends Phaser.Scene {
	protected tiled!: TiledMap;
	protected devices!: DeviceInput;
	protected view!: MatchView;
	protected playerId!: number;
	/** What is on the screen. */
	protected drawn!: MatchState;
	private sounds!: SoundPlayer;
	private results: Phaser.Time.TimerEvent | undefined;

	constructor(private readonly onReady: () => void) {
		super(MATCH_SCENE);
	}

	create() {
		const map = this.make.tilemap({ key: "map" });
		const tilesets = map.tilesets.map(({ name }) => {
			const tileset = map.addTilesetImage(name);
			if (!tileset) throw new Error(`Tileset not found: ${name}`);
			return tileset;
		});
		for (const { name } of map.layers) {
			if (name !== COLLISION_LAYER) map.createLayer(name, tilesets);
		}
		// Stops at the edges of the map, so nothing outside it shows.
		this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

		this.tiled = this.cache.tilemap.get("map").data as TiledMap;
		this.devices = new DeviceInput(this);
		this.view = new MatchView(this);
		this.sounds = new SoundPlayer(this);
	}

	/** Shows and plays what happened up to `state`, once. */
	protected present(events: readonly MatchEvent[], state: MatchState) {
		this.view.play(events, state);
		this.sounds.play(events, state, this.playerId);
	}

	/**
	 * Shows the minimap and the HUD. There has to be a match by then. `isCovered`
	 * is whether a bot plays the player's Hero now.
	 */
	protected showOverlays(isCovered: () => boolean = () => false) {
		const getState = () => this.drawn;
		const minimap: MinimapData = {
			map: this.tiled,
			getPlayerId: () => this.playerId,
			getState,
		};
		this.scene.launch("Minimap", minimap);
		const { blue, red } = laneMapFromTiled(this.tiled).teams;
		const hud: HudData = {
			getHeroId: () => this.playerId,
			getState,
			isCovered,
			bases: { blue: blue.base, red: red.base },
		};
		this.scene.launch("Hud", hud);
		this.game.events.once(Phaser.Core.Events.POST_RENDER, this.onReady);
	}

	/** Tells `onEnded` about the end of a match, a moment later. */
	protected endMatch(
		{ heroes }: MatchState,
		result: MatchResult,
		onEnded: (match: EndedMatch) => void,
	) {
		this.results = this.time.delayedCall(RESULTS_DELAY, () => {
			// Lets Space and the arrow keys work on the results screen.
			this.input.keyboard?.disableGlobalCapture();
			onEnded({ result, heroes, playerId: this.playerId });
		});
	}

	/** Makes ready for another match after one that ended or not. */
	protected clearResults() {
		this.results?.remove();
		this.input.keyboard?.enableGlobalCapture();
	}
}
