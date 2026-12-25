import { STEPS_PER_SECOND } from "../../sim/simulation";

const STEP_MS = 1000 / STEPS_PER_SECOND;

/** A frame longer than this, such as a hidden tab, does not catch up. */
const LONGEST_FRAME_MS = 250;

/** Turns frames of any length into fixed simulation steps. */
export class StepClock {
	private lastFrame: number | undefined;
	private owed = 0;

	/**
	 * How many steps to take at time `now`, in milliseconds. `blend` is how far
	 * that time is past the last of them, from 0 to 1 step. `ages` has how long
	 * ago each step began, in milliseconds, from the first to the last.
	 */
	advance(now: number): { steps: number; blend: number; ages: number[] } {
		const passed = now - (this.lastFrame ?? now);
		this.lastFrame = now;
		// Chrome sometimes gives a frame an earlier time than the one before it.
		this.owed += Math.min(Math.max(passed, 0), LONGEST_FRAME_MS);
		const steps = Math.floor(this.owed / STEP_MS);
		this.owed -= steps * STEP_MS;
		const ages = Array.from(
			{ length: steps },
			(_, step) => this.owed + (steps - 1 - step) * STEP_MS,
		);
		return { steps, blend: this.owed / STEP_MS, ages };
	}
}
