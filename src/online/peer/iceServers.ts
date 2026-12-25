import type { Clock } from "../session/clock";

// The servers that help two browsers to reach each other. Our STUN servers are
// enough for most of them, and Metered's TURN relay carries the rest. It is asked
// for when a Room opens. If anything goes wrong with that, the Room does without.

type IceServersOptions = {
	/** Always used. */
	stun: readonly RTCIceServer[];
	/** Where to ask for the relay. Without both, there is none. */
	relay: { domain?: string | undefined; apiKey?: string | undefined };
	/** How long that may take, in ms. */
	giveUpAfter: number;
	clock: Clock;
	/** Only tests change it. */
	fetch?: typeof globalThis.fetch;
};

/** Whether it is a TURN server as Metered lists them. */
const isRelay = (server: unknown): server is RTCIceServer => {
	if (typeof server !== "object" || server === null) return false;
	const { urls, username, credential } = server as Record<string, unknown>;
	return (
		typeof urls === "string" &&
		/^turns?:/.test(urls) &&
		typeof username === "string" &&
		typeof credential === "string"
	);
};

/**
 * Returns a way to get the servers. It never fails, and once it has the relay it
 * doesn't ask for it again.
 */
export const createIceServers = ({
	stun,
	relay: { domain, apiKey },
	giveUpAfter,
	clock,
	fetch = globalThis.fetch.bind(globalThis),
}: IceServersOptions): (() => Promise<RTCIceServer[]>) => {
	const askForRelay = async (): Promise<RTCIceServer[]> => {
		if (!domain || !apiKey) return [];
		const late = new AbortController();
		const timer = clock.setTimeout(() => late.abort(), giveUpAfter);
		try {
			const query = new URLSearchParams({ apiKey });
			const response = await fetch(
				`https://${domain}/api/v1/turn/credentials?${query}`,
				{ signal: late.signal },
			);
			if (!response.ok) throw new Error(`Metered said ${response.status}`);
			const servers: unknown = await response.json();
			return Array.isArray(servers) ? servers.filter(isRelay) : [];
		} catch (error) {
			console.warn("There is no relay, only direct connections.", error);
			return [];
		} finally {
			clock.clearTimeout(timer);
		}
	};

	let asked: Promise<RTCIceServer[]> | null = null;
	return async () => {
		const asking = (asked ??= askForRelay());
		const relays = await asking;
		// The browser may only have been offline, so the next try asks again.
		if (relays.length === 0 && asked === asking) asked = null;
		return [...stun, ...relays];
	};
};
