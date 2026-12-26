import type { HeroInput, MatchEvent, MatchState } from "../../sim/state";
import { StepClock } from "../match/StepClock";
import { type EndedMatch, type LoadingOptions, MatchScene } from "./MatchScene";

export type OnlineOptions = LoadingOptions & {
	/** The player's own Hero. */
	playerId: number;
	/**
	 * Asked before every frame: what to draw, and what has happened since the
	 * last time. Nothing while the match hasn't come yet.
	 */
	look: () => { state: MatchState; events: readonly MatchEvent[] } | null;
	/** Asked before every frame: the ids of the Heroes that bots play now. */
	getBots: () => readonly number[];
	/**
	 * Told 30 times a second what the player does in a step, which began `age` ms
	 * ago.
	 */
	control: (input: HeroInput, age: number) => void;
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
		super(options.onReady);
		this.options = options;
		this.playerId = options.playerId;
	}

	override update(time: number) {
		// First what the player does, so that this frame already shows it.
		const player = this.isShown
			? this.drawn.heroes.find(({ id }) => id === this.playerId)
			: undefined;
		for (const age of this.clock.advance(time).ages) {
			if (player) this.options.control(this.devices.read(player), age);
		}

		const shown = this.options.look();
		if (!shown) return;
		const { state, events } = shown;
		this.drawn = state;
		if (!this.isShown) {
			this.isShown = true;
			this.view.follow(this.cameras.main, this.playerId);
			this.showOverlays(() => this.options.getBots().includes(this.playerId));
		}
		this.present(events, state);
		this.view.draw(state, this.options.getBots());

		if (state.result && !this.hasEnded) {
			this.hasEnded = true;
			this.endMatch(state, state.result, this.options.onEnded);
		}
	}
}
