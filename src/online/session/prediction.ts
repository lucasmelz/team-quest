import { blendHero } from "../../game/match/blendStates";
import type { Simulation } from "../../sim/simulation";
import type { HeroState, MatchEvent, MatchState } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import { STEPS_PER_SECOND } from "../../sim/time";
import { prediction as config, roomTimeouts } from "../config";
import type { NumberedInput } from "./inputs";
import type { Shown } from "./room";
import type { OwnHero } from "./stateCodec";

const STEP_MS = 1000 / STEPS_PER_SECOND;
const MOST_PENDING = Math.round(config.longest / STEP_MS);

/** What the Host also tells of a Hero, once it happens there. */
type OwnEvent = MatchEvent & { type: "attack-started" | "ability-used" };
const isOwnEvent = (event: MatchEvent, heroId: number): event is OwnEvent =>
	(event.type === "attack-started" || event.type === "ability-used") &&
	event.heroId === heroId;
const isSame = (one: OwnEvent, other: OwnEvent) =>
	one.type === "ability-used" && other.type === "ability-used"
		? one.ability === other.ability
		: one.type === other.type;

/** How long the Host may take to tell of something that was shown already. */
const ECHO_WITHIN = 2 * config.longest;

const minus = (one: Point, other: Point): Point => ({
	x: one.x - other.x,
	y: one.y - other.y,
});
const NOWHERE_ELSE: Point = { x: 0, y: 0 };

/**
 * Moves a Guest's own Hero at once, by the rules of the match, and long before
 * the Host has the inputs. Every state from the Host says which of them are in
 * it. From there, the Hero takes the newer ones again, so it only ends up
 * somewhere else if something happened that the Guest couldn't know. All that is
 * done to the Hero, such as damage and stuns, comes only with those states.
 */
export const createPrediction = (
	{ stepHero }: Pick<Simulation, "stepHero">,
	heroId: number,
) => {
	/** The newest state, for where everyone else is. */
	let base: MatchState | null = null;
	let newestStep = -1;
	/** What the Host hasn't answered yet, from the oldest to the newest. */
	let pending: readonly NumberedInput[] = [];
	/**
	 * The Hero after all inputs, and the same without the last one. Null while
	 * only the Host can tell what it does, such as when a bot plays.
	 */
	let ahead: { before: HeroState; current: HeroState } | null = null;
	/** When the last input came, and when its step began. */
	let controlledAt = -Infinity;
	let steppedAt = -Infinity;

	/** How far off the Hero was drawn at `correctedAt`. This wears off. */
	let error = NOWHERE_ELSE;
	let correctedAt = 0;
	const errorAt = (now: number): Point => {
		const left = Math.exp((correctedAt - now) / config.smoothing);
		return { x: error.x * left, y: error.y * left };
	};
	const correct = (to: Point, now: number) => {
		error = Math.hypot(to.x, to.y) < config.snapFrom ? to : NOWHERE_ELSE;
		correctedAt = now;
	};

	/** Where the Hero was drawn last, and whether that was ahead of the Host. */
	let drawn: HeroState | null = null;
	let wasAhead = false;

	/** What the player hasn't seen or heard yet. */
	let fresh: OwnEvent[] = [];
	/** What they have, and the Host will tell again. */
	let echoes: { event: OwnEvent; until: number }[] = [];

	/** The Hero between its last two steps, or null if the Host has to say. */
	const placeAhead = (now: number): HeroState | null => {
		const isAnswered = pending.length < MOST_PENDING;
		const isPlayed = now - controlledAt <= roomTimeouts.inputStaleAfter;
		if (!ahead || !isAnswered || !isPlayed) return null;
		const blend = Math.min((now - steppedAt) / STEP_MS, 1);
		return blendHero(ahead.before, ahead.current, blend);
	};

	return {
		/** Takes a state that came at time `now`. An older one is ignored. */
		push: (state: MatchState, { applied, effects }: OwnHero, now: number) => {
			if (state.step <= newestStep) return;
			newestStep = state.step;
			const hero = state.heroes.find(({ id }) => id === heroId);
			if (!hero || applied === null || state.result) {
				ahead = null;
				return;
			}
			base = state;
			pending = pending.filter(({ number }) => number > applied);
			let current: HeroState = { ...hero, effects };
			for (const { input } of pending) {
				current = stepHero(current, input, state).hero;
			}
			const last = ahead;
			ahead = { before: current, current };
			// Nothing to smooth if the Hero isn't drawn from here.
			if (!last || !wasAhead) return;
			if (last.current.death && !current.death) {
				// It is back in its base.
				correct(NOWHERE_ELSE, now);
				return;
			}
			// What is drawn stays where it is for now.
			const moved = minus(current, last.current);
			correct(minus(errorAt(now), moved), now);
			const { x, y } = last.before;
			ahead.before = { ...last.before, x: x + moved.x, y: y + moved.y };
		},

		/**
		 * Takes one step with an input that goes out to the Host at time `now`. The
		 * step began `age` ms before.
		 */
		control: (numbered: NumberedInput, now: number, age: number) => {
			pending = [...pending, numbered].slice(-MOST_PENDING);
			controlledAt = now;
			steppedAt = now - age;
			if (!base || !ahead || pending.length >= MOST_PENDING) return;
			const before = ahead.current;
			const { hero, events } = stepHero(before, numbered.input, base);
			ahead = { before, current: hero };
			for (const event of events) {
				if (!isOwnEvent(event, heroId)) continue;
				fresh.push(event);
				echoes.push({ event, until: now + ECHO_WITHIN });
			}
		},

		/** The Host doesn't hear any inputs now. */
		stop: () => {
			pending = [];
			ahead = null;
		},

		/** What to draw at time `now`, with the own Hero where it already is. */
		look: (shown: Shown, now: number): Shown => {
			echoes = echoes.filter(({ until }) => until > now);
			const events: MatchEvent[] = [...fresh];
			fresh = [];
			for (const event of shown.events) {
				const echo = isOwnEvent(event, heroId)
					? echoes.find((each) => isSame(each.event, event))
					: undefined;
				if (echo) echoes = echoes.filter((each) => each !== echo);
				else events.push(event);
			}

			const { state } = shown;
			const behind = state.heroes.find(({ id }) => id === heroId);
			if (!behind) return { state, events };
			const place = placeAhead(now);
			const hero = place ?? behind;
			const isAhead = place !== null;
			if (drawn && wasAhead !== isAhead) {
				const isBack = drawn.death !== null && !hero.death;
				correct(isBack ? NOWHERE_ELSE : minus(drawn, hero), now);
			}
			wasAhead = isAhead;
			const { x, y } = errorAt(now);
			const own = { ...hero, x: hero.x + x, y: hero.y + y };
			drawn = own;
			return {
				state: {
					...state,
					heroes: state.heroes.map((each) => (each.id === heroId ? own : each)),
				},
				events,
			};
		},
	};
};
export type Prediction = ReturnType<typeof createPrediction>;
