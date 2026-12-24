import { blendStates } from "../../game/match/blendStates";
import type { MatchEvent, MatchState } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import type { Shown } from "./room";

const STEP_MS = 1000 / STEPS_PER_SECOND;

/**
 * How much one state changes the guess of how long states take to come. An
 * early one says more than a late one, which may only have been held up.
 */
const TRUST = { early: 0.2, late: 0.05 };
/** A state this far off the guess, in ms, means that the match had stopped. */
const JUMP = 1000;

/** Nothing older than this many steps is kept, such as while the tab is hidden. */
const KEPT_STEPS = 60;

/**
 * Draws a match a little behind its newest state, so that there is usually a
 * state on either side of the moment on the screen to blend between.
 */
export const createPlayback = (behind: number) => {
	/** From the oldest to the newest. */
	let states: MatchState[] = [];
	let events: { step: number; events: readonly MatchEvent[] }[] = [];
	/** When the match's step 0 would have come, in ms. */
	let start: number | undefined;

	const newest = () => states.at(-1);

	return {
		/** Takes a state that came at time `now`. An older one is ignored. */
		push: (state: MatchState, now: number) => {
			const last = newest();
			if (last && state.step <= last.step) return;
			states.push(state);
			const isKept = ({ step }: { step: number }) =>
				step >= state.step - KEPT_STEPS;
			states = states.filter(isKept);
			events = events.filter(isKept);

			const itsStart = now - state.step * STEP_MS;
			const off = itsStart - (start ?? itsStart);
			if (start === undefined || Math.abs(off) > JUMP) start = itsStart;
			else start += off * (off < 0 ? TRUST.early : TRUST.late);
		},

		/** Takes what happened in a step. It is shown when that step is. */
		pushEvents: (step: number, happened: readonly MatchEvent[]) => {
			if (happened.length > 0) events.push({ step, events: happened });
		},

		/** Goes on where it was, after the match has stood still for `ms`. */
		skip: (ms: number) => {
			if (start !== undefined) start += ms;
		},

		/** What to draw at time `now`, or nothing before the first state. */
		look: (now: number): Shown | null => {
			const last = newest();
			if (!last || start === undefined) return null;
			const step = Math.min((now - start - behind) / STEP_MS, last.step);

			const due = events.filter((each) => each.step <= step);
			events = events.filter((each) => each.step > step);

			const after = states.findIndex((state) => state.step >= step);
			const to = states[after] ?? last;
			const from = states[after - 1] ?? to;
			// What is before both of them is never drawn again.
			states = states.slice(Math.max(after - 1, 0));
			const between = to.step - from.step;
			return {
				state:
					between > 0
						? blendStates(from, to, (step - from.step) / between)
						: to,
				events: due.flatMap((each) => each.events),
			};
		},
	};
};
export type Playback = ReturnType<typeof createPlayback>;
