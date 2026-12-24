import type { HeroInput, MatchEvent, MatchState } from "../../sim/state";
import { StepClock } from "../match/StepClock";
import { type EndedMatch, MatchScene } from "./MatchScene";

export type OnlineOptions = {
	/** The player's own Hero. */
	playerId: number;
	/**
	 * Asked before every frame: what to draw, and what has happened since the
	 * last time. Nothing while the match hasn't come yet.
	 */
	look: () => { state: MatchState; events: readonly MatchEvent[] } | null;
	/** Asked before every frame: the ids of the Heroes that bots play now. */
	getBots: () => readonly number[];
	/** Told 30 times a second what the player does. */
	control: (input: HeroInput) => void;
	/** Told once, when the match has ended. */
	onEnded: (match: EndedMatch) => void;
};

/** One match in a Room. It runs elsewhere, and this only shows it. */
export class Online extends MatchScene {
	private readonly options: OnlineOptions;
	private readonly clock = new StepClock();
	private isShown = false;
	private hasEnded = false;

	constructor(options: OnlineOptions) {
		super();
		this.options = options;
		this.playerId = options.playerId;
	}

	override update(time: number) {
		const shown = this.options.look();
		if (!shown) return;
		const { state, events } = shown;
		this.drawn = state;
		if (!this.isShown) {
			this.isShown = true;
			this.view.follow(this.cameras.main, this.playerId);
			this.showOverlays(() => this.options.getBots().includes(this.playerId));
		}
		this.view.draw(state, this.options.getBots());
		this.view.play(events, state);

		const player = state.heroes.find(({ id }) => id === this.playerId);
		const { steps } = this.clock.advance(time);
		for (let i = 0; player && i < steps; i++) {
			this.options.control(this.devices.read(player));
		}

		if (state.result && !this.hasEnded) {
			this.hasEnded = true;
			this.endMatch(state, state.result, this.options.onEnded);
		}
	}
}
