import type { Clock } from "./clock";
import type { Connection, GuestTransport } from "./transport";

/** What is wrong with a connection, in both directions. */
export type Trouble = {
	/** Every message takes this much longer, in ms. */
	delay: number;
	/** And up to this much on top, in ms, different for each one. */
	variation: number;
	/**
	 * The part of the states and inputs, from 0 to 1, that newer ones overtake.
	 */
	outOfOrder: number;
};

/** How much longer a message takes that newer ones should overtake, in ms. */
const OVERTAKEN_BY = 100;

/**
 * Makes a Guest's connection worse, to try out how the game copes. As on a real
 * one, events still come in order.
 */
export const withTrouble = (
	transport: GuestTransport,
	clock: Clock,
	{ delay, variation, outOfOrder }: Trouble,
	random: () => number = Math.random,
): GuestTransport => {
	const time = () => delay + random() * variation;
	/** One direction of the events channel. */
	const createQueue = () => {
		const waiting: (() => void)[] = [];
		let lastAt = 0;
		return (arrive: () => void) => {
			waiting.push(arrive);
			const now = clock.now();
			lastAt = Math.max(lastAt, now + time());
			// Each timer takes the oldest one, so the order stays the same even if the
			// timers don't keep theirs.
			clock.setTimeout(() => waiting.shift()?.(), lastAt - now);
		};
	};
	const inAnyOrder = (arrive: () => void) => {
		const extra = random() < outOfOrder ? OVERTAKEN_BY : 0;
		clock.setTimeout(arrive, time() + extra);
	};

	return {
		...transport,
		connect: (handlers) => {
			const [toHost, fromHost] = [createQueue(), createQueue()];
			const connection = transport.connect({
				open: handlers.open,
				event: (message) => fromHost(() => handlers.event(message)),
				state: (bytes) => inAnyOrder(() => handlers.state(bytes)),
				// After the last event, which may say why.
				close: () => fromHost(handlers.close),
				fail: handlers.fail,
			});
			const slow: Connection = {
				sendEvent: (message) => toHost(() => connection.sendEvent(message)),
				sendState: (bytes) => inAnyOrder(() => connection.sendState(bytes)),
				get backlog() {
					return connection.backlog;
				},
				close: connection.close,
			};
			return slow;
		},
	};
};

/** The most that each one can be, so that a typo doesn't end the Room. */
const MOST_MS = 1000;

/**
 * Reads the trouble in a query such as `delay=150&variation=40&outOfOrder=10`,
 * in ms, ms and percent, or null if there is none.
 */
export const troubleFrom = (query: URLSearchParams): Trouble | null => {
	const read = (name: string, most: number) => {
		const text = query.get(name) ?? "";
		return /^\d+$/.test(text) ? Math.min(Number(text), most) : 0;
	};
	const trouble = {
		delay: read("delay", MOST_MS),
		variation: read("variation", MOST_MS),
		outOfOrder: read("outOfOrder", 100) / 100,
	};
	return Object.values(trouble).some((value) => value > 0) ? trouble : null;
};
