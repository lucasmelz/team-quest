import * as Phaser from "phaser";
import { type Simulation, createSimulation } from "../../sim/simulation";
import type {
	HeroClass,
	HeroState,
	MatchResult,
	MatchState,
} from "../../sim/state";
import {
	COLLISION_LAYER,
	type LaneMap,
	type TiledMap,
	laneMapFromTiled,
} from "../../sim/tiledMap";
import type { Loadout } from "../characters/gear";
import { DeviceInput } from "../input/DeviceInput";
import { MatchView } from "../match/MatchView";
import { StepClock } from "../match/StepClock";
import { blendStates } from "../match/blendStates";
import type { HudData } from "./Hud";
import type { MinimapData } from "./Minimap";
import { enemyGear, enemyInputs, placeEnemies } from "./practiceEnemies";

const PLAYER = 0;

/** How long everyone sees the Core fall before the results cover it, in ms. */
const RESULTS_DELAY = 1500;

/** Everything that the results screen shows. */
export type EndedMatch = {
	result: MatchResult;
	heroes: readonly HeroState[];
	/** The player's own Hero. */
	playerId: number;
};

export type PracticeOptions = {
	/** Asked before every frame, so changes show at once. */
	getLoadout: () => Loadout;
	/** Told when a match has ended, and with nothing when a new one starts. */
	onEnded: (match: EndedMatch | null) => void;
	/** Every match starts at this step, to try out its end without the wait. */
	startStep: number;
};

/** The player's Hero, both teams' minions and buildings, and simple enemies. */
export class Practice extends Phaser.Scene {
	private readonly options: PracticeOptions;
	private map!: LaneMap;
	private simulation!: Simulation;
	private devices!: DeviceInput;
	private view!: MatchView;
	private clock!: StepClock;
	private heroClass!: HeroClass;
	private previous!: MatchState;
	private current!: MatchState;
	/** What is on the screen, a moment behind `current`. */
	private drawn!: MatchState;
	private results: Phaser.Time.TimerEvent | undefined;

	constructor(options: PracticeOptions) {
		super("Practice");
		this.options = options;
	}

	/** Starts a new match, as the same class. */
	restart() {
		this.startMatch(this.options.getLoadout().heroClass);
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

		const tiled = this.cache.tilemap.get("map").data as TiledMap;
		this.map = laneMapFromTiled(tiled);
		this.simulation = createSimulation(this.map);
		this.devices = new DeviceInput(this);
		this.view = new MatchView(this);
		this.clock = new StepClock();
		this.restart();

		const camera = this.cameras.main;
		// Stops at the edges of the map, so nothing outside it shows.
		camera.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
		this.view.follow(camera, PLAYER);

		const minimap: MinimapData = {
			map: tiled,
			playerId: PLAYER,
			getState: () => this.drawn,
		};
		this.scene.launch("Minimap", minimap);
		const hud: HudData = { heroId: PLAYER, getState: () => this.drawn };
		this.scene.launch("Hud", hud);
	}

	override update(time: number) {
		const { heroClass, gear } = this.options.getLoadout();
		if (heroClass !== this.heroClass) this.startMatch(heroClass);

		const { steps, blend } = this.clock.advance(time);
		for (let i = 0; i < steps; i++) this.step();

		this.drawn = blendStates(this.previous, this.current, blend);
		this.view.draw(this.drawn, ({ id }) => enemyGear(id) ?? gear);
	}

	private startMatch(heroClass: HeroClass) {
		this.heroClass = heroClass;
		const { teams } = this.map;
		const [spawn] = teams.blue.spawns;
		if (!spawn) throw new Error("The map has no spawn points");
		this.current = {
			...this.simulation.start({
				seed: Date.now(),
				heroes: [
					{ id: PLAYER, team: "blue", heroClass, ...spawn },
					...placeEnemies(),
				],
			}),
			step: this.options.startStep,
		};
		this.previous = this.current;
		this.drawn = this.current;
		this.results?.remove();
		this.input.keyboard?.enableGlobalCapture();
		this.options.onEnded(null);
	}

	private step() {
		const player = this.drawn.heroes.find(({ id }) => id === PLAYER);
		if (!player) return;
		this.previous = this.current;
		const { state, events } = this.simulation.step(this.current, {
			[PLAYER]: this.devices.read(player),
			...enemyInputs(this.current),
		});
		this.current = state;
		this.view.play(events, state);
		for (const event of events) {
			if (event.type !== "match-ended") continue;
			const { result } = event;
			this.results = this.time.delayedCall(RESULTS_DELAY, () => {
				// Lets Space and the arrow keys work on the results screen.
				this.input.keyboard?.disableGlobalCapture();
				this.options.onEnded({
					result,
					heroes: state.heroes,
					playerId: PLAYER,
				});
			});
		}
	}
}
