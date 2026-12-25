/** Names a running timer, to stop it. Whatever the clock likes. */
type TimerId = unknown;

/**
 * Time, as a Room knows it. The app wraps the browser's timers in one, and
 * tests move one on by hand.
 */
export type Clock = {
	/** In ms. Only differences mean anything. */
	now: () => number;
	/** Calls `run` once, after `ms`. */
	setTimeout: (run: () => void, ms: number) => TimerId;
	clearTimeout: (timer: TimerId) => void;
};

/** Calls `onTick` 30 times a second, one for each step, until the result is called. */
export type StartTicking = (onTick: () => void) => () => void;

/** In ms. What each one is for is in `config.ts`. */
export type RoomTimeouts = Readonly<
	Record<
		| "stillTryingAfter"
		| "signallingGiveUpAfter"
		| "signallingRetryEvery"
		| "redialEvery"
		| "notFoundAfter"
		| "joinGiveUpAfter"
		| "inputStaleAfter"
		| "silentAfter"
		| "idleAfter"
		| "holdHeroFor"
		| "quietAfter"
		| "hostBackWithin"
		| "playersBackWithin"
		| "redialGiveUpAfter",
		number
	>
>;

/** A timer that waits for at most one thing at a time. */
export type Timer = {
	readonly running: boolean;
	/** Calls `run` after `ms`, instead of whatever it was waiting for. */
	start: (ms: number, run: () => void) => void;
	stop: () => void;
};

export const createTimer = (clock: Clock): Timer => {
	let id: TimerId;
	let running = false;
	const stop = () => {
		if (running) clock.clearTimeout(id);
		running = false;
	};
	return {
		get running() {
			return running;
		},
		start: (ms, run) => {
			stop();
			running = true;
			id = clock.setTimeout(() => {
				running = false;
				run();
			}, ms);
		},
		stop,
	};
};
