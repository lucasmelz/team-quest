import * as Phaser from "phaser";
import { type Simulation, createSimulation } from "../../sim/simulation";
import type { HeroClass, MatchState } from "../../sim/state";
import { type TiledMap, gridFromTiled } from "../../sim/tiledMap";
import type { Loadout } from "../characters/gear";
import { DeviceInput } from "../input/DeviceInput";
import { MatchView } from "../match/MatchView";
import { StepClock } from "../match/StepClock";
import { blendStates } from "../match/blendStates";
import { partnerGear, partnerInput } from "./practicePartner";

const PLAYER = 0;
const PARTNER = 1;

/** The player's Hero and a partner of the other class, on the open map. */
export class Practice extends Phaser.Scene {
	private readonly getLoadout: () => Loadout;
	private simulation!: Simulation;
	private devices!: DeviceInput;
	private view!: MatchView;
	private clock!: StepClock;
	private heroClass!: HeroClass;
	private previous!: MatchState;
	private current!: MatchState;
	/** What is on the screen, a moment behind `current`. */
	private drawn!: MatchState;

	/** `getLoadout` is asked before every frame, so changes show at once. */
	constructor(getLoadout: () => Loadout) {
		super("Practice");
		this.getLoadout = getLoadout;
	}

	create() {
		const map = this.make.tilemap({ key: "map" });
		const tileset = map.addTilesetImage("grass", "grass");
		if (!tileset) throw new Error("Tileset not found");
		for (const layer of ["Floor", "Water", "Trees"]) {
			map.createLayer(layer, tileset);
		}

		const tiled = this.cache.tilemap.get("map").data as TiledMap;
		this.simulation = createSimulation({ grid: gridFromTiled(tiled) });
		this.devices = new DeviceInput(this);
		this.view = new MatchView(this);
		this.clock = new StepClock();
		this.startMatch(this.getLoadout().heroClass);

		const camera = this.cameras.main;
		// Stops at the edges of the map, so nothing outside it shows.
		camera.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
		camera.setZoom(2);
		this.view.follow(camera, PLAYER);
	}

	override update(time: number) {
		const { heroClass, gear } = this.getLoadout();
		if (heroClass !== this.heroClass) this.startMatch(heroClass);

		const { steps, blend } = this.clock.advance(time);
		for (let i = 0; i < steps; i++) this.step();

		this.drawn = blendStates(this.previous, this.current, blend);
		this.view.draw(this.drawn, (hero) =>
			hero.id === PLAYER ? gear : partnerGear[hero.heroClass],
		);
	}

	private startMatch(heroClass: HeroClass) {
		this.heroClass = heroClass;
		this.current = this.simulation.start({
			seed: Date.now(),
			heroes: [
				{ id: PLAYER, heroClass, x: 400, y: 300 },
				{
					id: PARTNER,
					heroClass: heroClass === "archer" ? "knight" : "archer",
					x: 200,
					y: 220,
				},
			],
		});
		this.previous = this.current;
		this.drawn = this.current;
	}

	private step() {
		const player = this.drawn.heroes.find(({ id }) => id === PLAYER);
		if (!player) return;
		this.previous = this.current;
		this.current = this.simulation.step(this.current, {
			[PLAYER]: this.devices.read(player),
			[PARTNER]: partnerInput(this.current.step),
		}).state;
	}
}
