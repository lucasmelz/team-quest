import { placeTeams } from "../../sim/botMatch";
import { type Bots, type Difficulty, createBots } from "../../sim/bots";
import { createRandom } from "../../sim/random";
import { type Simulation, createSimulation } from "../../sim/simulation";
import type {
	HeroClass,
	HeroInput,
	MatchState,
} from "../../sim/state";
import { type LaneMap, laneMapFromTiled } from "../../sim/tiledMap";
import { type Loadout, defaultGear } from "../characters/gear";
import { StepClock } from "../match/StepClock";
import { blendStates } from "../match/blendStates";
import { type EndedMatch, MatchScene } from "./MatchScene";

/** Whose Heroes the player can choose from. Bots play all the others. */
const PLAYER_TEAM = "blue";

export type PracticeOptions = {
	/** Asked before every frame, so changes show at once. */
	getLoadout: () => Loadout;
	/** The level of all bots. A new one starts a new match. */
	getDifficulty: () => Difficulty;
	/** Told when a match has ended, and with nothing when a new one starts. */
	onEnded: (match: EndedMatch | null) => void;
	/** Every match starts at this step, to try out its end without the wait. */
	startStep: number;
};

/** A whole match, with the player as one of the Blue Heroes and five bots. */
export class Practice extends MatchScene {
	private readonly options: PracticeOptions;
	private map!: LaneMap;
	private simulation!: Simulation;
	private bots!: Bots;
	/** Where the bots of this match get their luck from. */
	private random!: () => number;
	private clock!: StepClock;
	private heroClass!: HeroClass;
	private difficulty!: Difficulty;
	private previous!: MatchState;
	private current!: MatchState;

	constructor(options: PracticeOptions) {
		super();
		this.options = options;
	}

	/** Starts a new match, as the chosen class and against the chosen bots. */
	restart() {
		const { getLoadout, getDifficulty } = this.options;
		this.startMatch(getLoadout().heroClass, getDifficulty());
	}

	override create() {
		super.create();
		this.map = laneMapFromTiled(this.tiled);
		this.simulation = createSimulation(this.map);
		this.bots = createBots(this.map);
		this.clock = new StepClock();
		this.restart();
		this.showOverlays();
	}

	override update(time: number) {
		const { heroClass, gear } = this.options.getLoadout();
		const difficulty = this.options.getDifficulty();
		if (heroClass !== this.heroClass || difficulty !== this.difficulty) {
			this.startMatch(heroClass, difficulty);
		}

		const { steps, blend } = this.clock.advance(time);
		for (let i = 0; i < steps; i++) this.step();

		this.drawn = blendStates(this.previous, this.current, blend);
		this.view.draw(this.drawn, (hero) =>
			hero.id === this.playerId ? gear : defaultGear[hero.heroClass],
		);
	}

	private startMatch(heroClass: HeroClass, difficulty: Difficulty) {
		this.heroClass = heroClass;
		this.difficulty = difficulty;
		const heroes = placeTeams(this.map);
		const player = heroes.find(
			(hero) => hero.team === PLAYER_TEAM && hero.heroClass === heroClass,
		);
		if (!player) throw new Error(`No Hero to play as: ${heroClass}`);
		this.playerId = player.id;
		this.view.follow(this.cameras.main, player.id);
		const seed = Date.now();
		this.random = createRandom(seed);
		this.current = {
			...this.simulation.start({ seed, heroes }),
			step: this.options.startStep,
		};
		this.previous = this.current;
		this.drawn = this.current;
		this.clearResults();
		this.options.onEnded(null);
	}

	private step() {
		const player = this.drawn.heroes.find(({ id }) => id === this.playerId);
		if (!player) return;
		this.previous = this.current;
		const inputs: Record<number, HeroInput> = {};
		for (const { id } of this.current.heroes) {
			inputs[id] =
				id === this.playerId
					? this.devices.read(player)
					: this.bots.chooseInput(
							this.current,
							id,
							this.difficulty,
							this.random,
						);
		}
		const { state, events } = this.simulation.step(this.current, inputs);
		this.current = state;
		this.view.play(events, state);
		for (const event of events) {
			if (event.type !== "match-ended") continue;
			this.endMatch(state, event.result, this.options.onEnded);
		}
	}
}
