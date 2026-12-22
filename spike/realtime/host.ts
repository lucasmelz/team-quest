import type { DataConnection } from "peerjs";
import { linkStats, openPeer } from "./network.ts";
import { decodeInput, encodeState } from "./protocol.ts";
import { Beat, round, summarise } from "./stats.ts";
import type { Tick, TimerRequest } from "./timer.worker.ts";

type HostOptions = {
	room: string;
	guests: number;
	seconds: number;
	stateBytes: number;
	label: string;
	config: RTCConfiguration;
	say: (text: string) => void;
};

const stepRate = 30;
const stateRate = 20;
/** Two updates waiting to go out: the Guest is backed up, so skip it. */
const backedUpAt = 2;

type Guest = {
	link: DataConnection;
	inputSeq: number;
	inputSentAt: number;
	inputAt: number;
	inputs: number;
	lateInputs: number;
	sent: number;
	skipped: number;
	buffered: number[];
	report: unknown;
};

/** What is measured apart for the time the tab is visible and hidden. */
const createPhase = () => ({
	steps: new Beat(),
	sends: new Beat(),
	workerSteps: new Beat(),
	pageTimer: new Beat(),
	workerToPage: [] as number[],
	payloadBytes: 0,
});
type Phase = ReturnType<typeof createPhase>;

const runHost = async (options: HostOptions): Promise<unknown> => {
	const { room, seconds, stateBytes, config, say } = options;
	const peer = await openPeer(config, room);
	const guests: Guest[] = [];
	let recording = false;
	say(`Room open. Waiting for ${options.guests} Guests.`);

	await new Promise<void>((everyoneIn) => {
		peer.on("connection", (link) => {
			link.on("open", () => {
				const guest: Guest = {
					link,
					inputSeq: 0,
					inputSentAt: 0,
					inputAt: 0,
					inputs: 0,
					lateInputs: 0,
					sent: 0,
					skipped: 0,
					buffered: [],
					report: null,
				};
				link.on("data", (data) => {
					if (typeof data === "string") {
						guest.report = JSON.parse(data);
						return;
					}
					const input = decodeInput(data as ArrayBuffer);
					if (recording) guest.inputs++;
					if (input.seq <= guest.inputSeq) {
						if (recording) guest.lateInputs++;
						return;
					}
					guest.inputSeq = input.seq;
					guest.inputSentAt = input.sentAt;
					guest.inputAt = performance.now();
				});
				guests.push(guest);
				say(`${guests.length} of ${options.guests} Guests are in.`);
				if (guests.length === options.guests) everyoneIn();
			});
		});
	});

	const phases: Record<string, Phase> = {};
	const visibility: { atSecond: number; state: string }[] = [];
	const timeline: { state: string; steps: number; sends: number }[] = [];
	let phase: Phase;
	let started = 0;
	let seq = 0;
	let skippedSteps = 0;

	const elapsed = () => (performance.now() - started) / 1000;
	const enterPhase = () => {
		if (phase)
			for (const beat of [
				phase.steps,
				phase.sends,
				phase.workerSteps,
				phase.pageTimer,
			])
				beat.pause();
		const state = document.visibilityState;
		phases[state] ??= createPhase();
		phase = phases[state];
		visibility.push({ atSecond: round(elapsed()), state });
	};
	const onVisibility = () => recording && enterPhase();
	document.addEventListener("visibilitychange", onVisibility);

	/** Counts per ten seconds, to show a change part of the way through. */
	const bucket = () => {
		const index = Math.floor(elapsed() / 10);
		while (timeline.length <= index)
			timeline.push({ state: "", steps: 0, sends: 0 });
		const current = timeline[index]!;
		current.state = document.visibilityState;
		return current;
	};

	const step = (sentAt: number) => {
		const now = performance.now();
		phase.steps.hit(now);
		phase.workerSteps.hit(sentAt);
		phase.workerToPage.push(performance.timeOrigin + now - sentAt);
		bucket().steps++;
	};

	const sendState = () => {
		seq++;
		const now = performance.now();
		if (recording) {
			phase.sends.hit(now);
			bucket().sends++;
		}
		for (const guest of guests) {
			const channel = guest.link.dataChannel;
			if (!guest.link.open || channel?.readyState !== "open") continue;
			if (recording) guest.buffered.push(channel.bufferedAmount);
			if (channel.bufferedAmount >= backedUpAt * stateBytes) {
				if (recording) guest.skipped++;
				continue;
			}
			void guest.link.send(
				encodeState(
					{
						seq,
						recording,
						hostHidden: document.hidden,
						inputSeq: guest.inputSeq,
						inputSentAt: guest.inputSentAt,
						heldFor: now - guest.inputAt,
					},
					stateBytes,
				),
			);
			if (recording) {
				guest.sent++;
				phase.payloadBytes += stateBytes;
			}
		}
	};

	const worker = new Worker(new URL("./timer.worker.ts", import.meta.url), {
		type: "module",
	});
	worker.onmessage = ({ data }: MessageEvent<Tick>) => {
		if (data.name === "state") sendState();
		else if (recording) {
			step(data.sentAt);
			skippedSteps = data.skipped;
		}
	};
	const rates: TimerRequest = [
		{ name: "step", interval: 1000 / stepRate },
		{ name: "state", interval: 1000 / stateRate },
	];
	worker.postMessage(rates);

	// The page's own timer, for comparison: it shows whether the browser was
	// really holding this tab back.
	const pageTimer = setInterval(() => {
		if (recording) phase.pageTimer.hit(performance.now());
	}, 1000 / stepRate);

	// Whether the run is over is checked on the worker's ticks too: the page's
	// timers may be held back for a minute at a time.
	const waitUntil = (done: () => boolean) =>
		new Promise<void>((resolve) => {
			const check = () => {
				if (!done()) return;
				worker.removeEventListener("message", check);
				resolve();
			};
			worker.addEventListener("message", check);
		});
	const wait = (ms: number) => {
		const until = performance.now() + ms;
		return waitUntil(() => performance.now() >= until);
	};

	await wait(2000);
	const before = await Promise.all(guests.map(({ link }) => linkStats(link)));
	const startedAt = new Date().toISOString();
	started = performance.now();
	enterPhase();
	recording = true;
	say(`Recording for ${seconds} s. You can hide this tab now.`);
	await wait(seconds * 1000);
	recording = false;
	const lasted = elapsed();
	const after = await Promise.all(guests.map(({ link }) => linkStats(link)));

	const giveUp = performance.now() + 5000;
	await waitUntil(
		() =>
			performance.now() > giveUp || guests.every(({ report }) => report !== null),
	);
	clearInterval(pageTimer);
	worker.terminate();
	document.removeEventListener("visibilitychange", onVisibility);
	peer.destroy();

	let onTheWire = 0;
	const guestResults = guests.map((guest, index) => {
		const from = before[index];
		const to = after[index];
		const bytes = from && to ? to.bytesSent - from.bytesSent : 0;
		const packets = from && to ? to.packetsSent - from.packetsSent : 0;
		onTheWire += bytes;
		return {
			route: to && {
				local: to.local,
				remote: to.remote,
				relayProtocol: to.relayProtocol,
				browserRttMs: to.rttMs,
			},
			statesSent: guest.sent,
			statesSkippedBackedUp: guest.skipped,
			bufferedAmount: summarise(guest.buffered),
			transportBytesPerSecond: Math.round(bytes / lasted),
			packetsPerState: guest.sent ? round(packets / guest.sent) : null,
			inputsReceived: guest.inputs,
			lateInputs: guest.lateInputs,
			guest: guest.report,
		};
	});

	return {
		label: options.label,
		startedAt,
		userAgent: navigator.userAgent,
		seconds: round(lasted),
		stateBytes,
		relayForced: config.iceTransportPolicy === "relay",
		visibility,
		skippedSteps,
		host: Object.fromEntries(
			Object.entries(phases).map(([state, each]) => {
				const sends = each.sends.summary();
				return [
					state,
					{
						steps: each.steps.summary(),
						sends,
						workerSteps: each.workerSteps.summary(),
						workerToPageMs: summarise(each.workerToPage),
						pageTimerForComparison: each.pageTimer.summary(),
						payloadBytesPerSecond: sends.seconds
							? Math.round(each.payloadBytes / sends.seconds)
							: null,
					},
				];
			}),
		),
		upload: {
			// As the browser counts it: with DTLS and SCTP, without UDP and IP.
			transportBytesPerSecond: Math.round(onTheWire / lasted),
			transportMbps: round((onTheWire * 8) / lasted / 1e6),
		},
		guests: guestResults,
		timelinePer10s: timeline,
	};
};

export { runHost };
