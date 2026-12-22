import { type DataConnection, Peer } from "peerjs";
import { round } from "./stats.ts";

type Relay = { domain: string; apiKey: string; force: boolean };

const stun: RTCIceServer[] = [
	{ urls: "stun:stun.l.google.com:19302" },
	{ urls: "stun:stun.cloudflare.com:3478" },
];

/** The relay's settings are only ever typed in: never stored or exported. */
const rtcConfig = async (relay: Relay): Promise<RTCConfiguration> => {
	let iceServers = stun;
	if (relay.domain && relay.apiKey) {
		const query = new URLSearchParams({ apiKey: relay.apiKey });
		const response = await fetch(
			`https://${relay.domain}/api/v1/turn/credentials?${query}`,
		);
		if (!response.ok) throw new Error(`Metered answered ${response.status}`);
		iceServers = [...stun, ...((await response.json()) as RTCIceServer[])];
	} else if (relay.force) {
		throw new Error("Forcing the relay needs Metered's domain and API key");
	}
	return { iceServers, iceTransportPolicy: relay.force ? "relay" : "all" };
};

const openPeer = (config: RTCConfiguration, id?: string): Promise<Peer> =>
	new Promise((resolve, reject) => {
		const options = {
			host: "0.peerjs.com",
			port: 443,
			path: "/",
			secure: true,
			debug: 1,
			config,
		};
		const peer = id ? new Peer(id, options) : new Peer(options);
		peer.on("open", () => resolve(peer));
		peer.on("error", reject);
	});

type LinkStats = {
	local: string;
	remote: string;
	relayProtocol: string | null;
	rttMs: number | null;
	bytesSent: number;
	packetsSent: number;
};

/** The route in use, by candidate type only: no addresses are kept. */
const linkStats = async (link: DataConnection): Promise<LinkStats | null> => {
	const report = await link.peerConnection.getStats();
	const all = new Map<string, any>();
	report.forEach((entry) => all.set(entry.id, entry));
	const entries = [...all.values()];
	const transport = entries.find((entry) => entry.type === "transport");
	const pair =
		all.get(transport?.selectedCandidatePairId) ??
		entries.find(
			(entry) =>
				entry.type === "candidate-pair" &&
				(entry.selected || (entry.nominated && entry.state === "succeeded")),
		);
	if (!pair) return null;
	const local = all.get(pair.localCandidateId);
	const rtt = pair.currentRoundTripTime;
	return {
		local: `${local?.candidateType}/${local?.protocol}`,
		remote: String(all.get(pair.remoteCandidateId)?.candidateType),
		relayProtocol: local?.relayProtocol ?? null,
		rttMs: rtt === undefined ? null : round(rtt * 1000),
		bytesSent: pair.bytesSent ?? transport?.bytesSent ?? 0,
		packetsSent: pair.packetsSent ?? transport?.packetsSent ?? 0,
	};
};

export { type LinkStats, linkStats, openPeer, type Relay, rtcConfig };
