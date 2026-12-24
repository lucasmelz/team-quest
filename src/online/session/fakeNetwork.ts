import type { Clock } from "./clock";
import type {
	Connection,
	ConnectionHandlers,
	GuestTransport,
	HostTransport,
	SignallingHandlers,
} from "./transport";

// An in-memory network for tests, with one Room: a Host and any number of
// Guests. Everything takes time on the test's clock, so a test decides when the
// other side hears of something.

/** One end of a connection. */
type End = { handlers: ConnectionHandlers | null; closed: boolean };

/** How the way from the Host to a Guest and back is. A test changes it. */
type Line = {
	/** Asked for every message, in ms. States can overtake each other. */
	delay: () => number;
	/** While stalled, no states get through. They wait, and add to the backlog. */
	stall: (isStalled: boolean) => void;
};

/** A line, with what the two ends of its connections need of it. */
type OpenLine = Line & {
	readonly isStalled: boolean;
	/** Called when the line isn't stalled any more. */
	released: Set<() => void>;
};

const createLine = (delay: number): OpenLine => {
	let isStalled = false;
	const released = new Set<() => void>();
	return {
		delay: () => delay,
		get isStalled() {
			return isStalled;
		},
		released,
		stall: (stalls) => {
			isStalled = stalls;
			if (!stalls) for (const flush of released) flush();
		},
	};
};

export const createFakeNetwork = (clock: Clock) => {
	let hosting: ((connection: Connection) => ConnectionHandlers) | null = null;
	const signalling = new Set<SignallingHandlers>();

	const endpoint = (self: End, other: End, line: OpenLine): Connection => {
		/** When the last event arrives. The next one can't come before it. */
		let lastEvent = 0;
		let waiting: ArrayBuffer[] = [];
		const arriveIn = (ms: number, tell: (to: ConnectionHandlers) => void) =>
			clock.setTimeout(() => {
				if (!other.closed && other.handlers) tell(other.handlers);
			}, ms);
		const inOrder = (tell: (to: ConnectionHandlers) => void) => {
			lastEvent = Math.max(lastEvent, clock.now() + line.delay());
			arriveIn(lastEvent - clock.now(), tell);
		};
		const flush = () => {
			if (line.isStalled) return;
			for (const bytes of waiting) {
				arriveIn(line.delay(), ({ state }) => state(bytes));
			}
			waiting = [];
		};
		line.released.add(flush);
		return {
			sendEvent: (message) => {
				if (self.closed) return;
				const copy = JSON.parse(JSON.stringify(message)) as unknown;
				inOrder(({ event }) => event(copy));
			},
			sendState: (bytes) => {
				if (self.closed) return;
				waiting.push(bytes.slice(0));
				flush();
			},
			get backlog() {
				return waiting.reduce((sum, { byteLength }) => sum + byteLength, 0);
			},
			close: () => {
				if (self.closed) return;
				self.closed = true;
				inOrder(({ close }) => {
					other.closed = true;
					close();
				});
			},
		};
	};

	const network = {
		/** Whether the server that introduces browsers answers. */
		serverAnswers: true,
		/** Whether two browsers can reach each other once introduced. */
		reachable: true,
		/** Everyone loses the server. Open connections live on. */
		loseServer: () => {
			hosting = null;
			const told = [...signalling];
			signalling.clear();
			for (const { lost } of told) lost();
		},
	};

	const reach = (handlers: SignallingHandlers, reached: () => void) =>
		clock.setTimeout(() => {
			if (!network.serverAnswers) {
				handlers.lost();
				return;
			}
			signalling.add(handlers);
			reached();
			handlers.open();
		}, 0);

	const host = (): HostTransport => {
		const mine: Connection[] = [];
		return {
			open: (handlers) =>
				reach(handlers, () => {
					hosting = (connection) => {
						mine.push(connection);
						return handlers.accept(connection);
					};
				}),
			close: () => {
				hosting = null;
				for (const connection of mine) connection.close();
			},
		};
	};

	/** A new browser, with its own line to the Host. */
	const guest = (delay = 0): { transport: GuestTransport; line: Line } => {
		const line = createLine(delay);
		const mine: Connection[] = [];
		const transport: GuestTransport = {
			open: (handlers) => reach(handlers, () => {}),
			connect: (handlers) => {
				const [guestEnd, hostEnd]: [End, End] = [
					{ handlers, closed: false },
					{ handlers: null, closed: false },
				];
				const connection = endpoint(guestEnd, hostEnd, line);
				mine.push(connection);
				clock.setTimeout(() => {
					if (guestEnd.closed) return;
					if (!hosting || !network.reachable) {
						guestEnd.closed = true;
						handlers.fail(hosting ? "unreachable" : "host-missing");
						return;
					}
					hostEnd.handlers = hosting(endpoint(hostEnd, guestEnd, line));
					hostEnd.handlers.open();
					handlers.open();
				}, line.delay());
				return connection;
			},
			close: () => {
				for (const connection of mine) connection.close();
			},
		};
		return { transport, line };
	};

	return Object.assign(network, { host, guest });
};
export type FakeNetwork = ReturnType<typeof createFakeNetwork>;
