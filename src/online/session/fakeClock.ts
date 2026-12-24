import type { Clock, StartTicking } from "./clock";
import { STEPS_PER_SECOND } from "../../sim/time";

/** A clock for tests. It stands still until a test moves it on. */
export const createFakeClock = () => {
	let now = 0;
	let ids = 0;
	const timers = new Map<number, { at: number; run: () => void }>();
	/** The next timer that is due by then. The older one of two at once. */
	const nextBy = (until: number) =>
		[...timers]
			.filter(([, { at }]) => at <= until)
			.sort(([a, one], [b, other]) => one.at - other.at || a - b)[0];

	const clock: Clock = {
		now: () => now,
		setTimeout: (run, ms) => {
			ids += 1;
			timers.set(ids, { at: now + ms, run });
			return ids;
		},
		clearTimeout: (id) => {
			timers.delete(id as number);
		},
	};
	const startTicking: StartTicking = (onTick) => {
		const startedAt = now;
		let ticks = 0;
		let id: unknown;
		const wait = () => {
			ticks += 1;
			const at = startedAt + (ticks * 1000) / STEPS_PER_SECOND;
			id = clock.setTimeout(() => {
				wait();
				onTick();
			}, at - now);
		};
		wait();
		return () => clock.clearTimeout(id);
	};

	return {
		...clock,
		startTicking,
		/** Moves the time on, and runs every timer on the way in order. */
		advance: (ms: number) => {
			const until = now + ms;
			for (let due = nextBy(until); due; due = nextBy(until)) {
				const [id, { at, run }] = due;
				timers.delete(id);
				now = at;
				run();
			}
			now = until;
		},
	};
};
export type FakeClock = ReturnType<typeof createFakeClock>;
