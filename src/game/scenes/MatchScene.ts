import * as Phaser from "phaser";
import type {
	HeroInput,
	HeroState,
	MatchEvent,
	MatchResult,
	MatchState,
} from "../../sim/state";
import {
	COLLISION_LAYER,
	type LaneMap,
	type TiledMap,
	laneMapFromTiled,
} from "../../sim/tiledMap";
import { DeviceInput } from "../input/DeviceInput";
import type { HeroControls } from "../input/HeroControls";
import { AimView } from "../match/AimView";
import { GreyPicture } from "../match/GreyPicture";
import { MatchView } from "../match/MatchView";
import type { PhoneLink } from "../phoneLink";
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
	/** Only on a phone, where the page has the controls. */
	phone?: PhoneLink | undefined;
};

/** The map and everything on it, wherever the match itself runs. */
export abstract class MatchScene extends Phaser.Scene {
	protected tiled!: TiledMap;
	protected map!: LaneMap;
	protected view!: MatchView;
	protected playerId!: number;
	/** What is on the screen. */
	protected drawn!: MatchState;
	/** Set on phones only. */
	protected readonly phone: PhoneLink | undefined;
	private readonly onReady: () => void;
	private controls!: HeroControls;
	/** How the player aims, on phones only. On a computer, the HUD shows the mouse. */
	private aim: AimView | undefined;
	/** Shown while the player is dead. On a computer, the HUD is enough. */
	private grey: GreyPicture | undefined;
	private sounds!: SoundPlayer;
	private results: Phaser.Time.TimerEvent | undefined;

	constructor({ onReady, phone }: LoadingOptions) {
		super(MATCH_SCENE);
		this.onReady = onReady;
		this.phone = phone;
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
		this.map = laneMapFromTiled(this.tiled);
		this.view = new MatchView(this);
		if (this.phone) {
			this.phone.touch.useMap(this.map);
			this.controls = this.phone.touch;
			this.aim = new AimView(this, this.view, this.map);
			this.grey = new GreyPicture(this);
		} else {
			this.controls = new DeviceInput(this);
		}
		this.sounds = new SoundPlayer(this);
	}

	/** What the player does in one step, from what they see. */
	protected readControls(hero: HeroState): HeroInput {
		return this.controls.read(hero, this.drawn);
	}

	/** Draws `drawn`. `bots` are the ids of the Heroes that bots play now. */
	protected drawMatch(bots: readonly number[] = []) {
		const { drawn: state, phone, map, tiled } = this;
		this.view.draw(state, bots);
		const hero = state.heroes.find(({ id }) => id === this.playerId);
		if (!phone || !hero) return;
		this.aim?.draw(hero, phone.touch.aiming(hero, state));
		this.grey?.show(hero.death !== null);
		const isCovered = bots.includes(hero.id);
		phone.frame.set({ state, hero, isCovered, map, tiled });
	}

	/** Shows and plays what happened up to `state`, once. */
	protected present(events: readonly MatchEvent[], state: MatchState) {
		this.view.play(events, state);
		this.sounds.play(events, state, this.playerId);
	}

	/**
	 * Shows the minimap and the HUD. There has to be a match by then. `isCovered`
	 * is whether a bot plays the player's Hero now. On a phone, the page has both.
	 */
	protected showOverlays(isCovered: () => boolean = () => false) {
		this.game.events.once(Phaser.Core.Events.POST_RENDER, this.onReady);
		if (this.phone) return;
		const getState = () => this.drawn;
		const minimap: MinimapData = {
			map: this.tiled,
			getPlayerId: () => this.playerId,
			getState,
		};
		this.scene.launch("Minimap", minimap);
		const { blue, red } = this.map.teams;
		const hud: HudData = {
			getHeroId: () => this.playerId,
			getState,
			isCovered,
			bases: { blue: blue.base, red: red.base },
		};
		this.scene.launch("Hud", hud);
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
