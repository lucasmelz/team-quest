import type { DataConnection } from "peerjs";
import { openPeer } from "./network.ts";
import { decodeState, encodeInput } from "./protocol.ts";
import { Beat, summarise } from "./stats.ts";
import type { TimerRequest } from "./timer.worker.ts";

const inputRate = 30;
const giveUpAfter = 30_000;

/** What a Guest measures, apart for the time the Host is visible and hidden. */
const createPhase = () => ({
	updates: new Beat(),
	rtt: [] as number[],
	inputToState: [] as number[],
	late: 0,
	neverCame: 0,
});
type Phase = ReturnType<typeof createPhase>;

const connect = async (
	room: string,
	config: RTCConfiguration,
): Promise<DataConnection> => {
	const peer = await openPeer(config);
	return new Promise((resolve, reject) => {
		peer.on("error", reject);
		const link = peer.connect(room, {
			reliable: false,
			serialization: "raw",
		});
		link.on("open", () => resolve(link));
		link.on("error", reject);
		setTimeout(() => {
			if (link.open) return;
			peer.destroy();
			reject(new Error("Couldn't reach the Host"));
		}, giveUpAfter);
	});
};

/** Plays one Guest until the Host's recording ends, and sends it the results. */
const runGuest = async (
	room: string,
	config: RTCConfiguration,
	say: (text: string) => void,
): Promise<void> => {
	say("Connecting…");
	const link = await connect(room, config);
	say("Connected.");

	const phases: Record<string, Phase> = {};
	const guestVisibility = new Set<string>();
	let phase: Phase | null = null;
	let newest = 0;
	let answered = 0;
	let inputSeq = 0;
	let recorded = false;

	const worker = new Worker(new URL("./timer.worker.ts", import.meta.url), {
		type: "module",
	});
	const inputs: TimerRequest = [{ name: "input", interval: 1000 / inputRate }];
	worker.postMessage(inputs);
	worker.onmessage = () => {
		if (!link.open) return;
		void link.send(
			encodeInput({ seq: ++inputSeq, sentAt: performance.now() }),
		);
	};

	await new Promise<void>((over) => {
		link.on("close", over);
		link.on("data", (data) => {
			const now = performance.now();
			const state = decodeState(data as ArrayBuffer);
			if (!state.recording) {
				newest = Math.max(newest, state.seq);
				if (recorded) over();
				return;
			}
			if (!recorded) say("Recording.");
			recorded = true;
			guestVisibility.add(document.visibilityState);

			const name = state.hostHidden ? "hostHidden" : "hostVisible";
			phases[name] ??= createPhase();
			if (phase !== phases[name]) phase?.updates.pause();
			phase = phases[name];

			if (state.seq <= newest) {
				phase.late++;
				phase.neverCame--;
				return;
			}
			phase.neverCame += state.seq - newest - 1;
			newest = state.seq;
			phase.updates.hit(now);
			if (state.inputSeq > answered) {
				answered = state.inputSeq;
				const sinceInput = now - state.inputSentAt;
				phase.inputToState.push(sinceInput);
				phase.rtt.push(sinceInput - state.heldFor);
			}
		});
	});
	worker.terminate();

	const report = {
		userAgent: navigator.userAgent,
		guestVisibility: [...guestVisibility],
		phases: Object.fromEntries(
			Object.entries(phases).map(([name, each]) => [
				name,
				{
					updates: each.updates.summary(),
					lateOrOutOfOrder: each.late,
					neverCameOrSkipped: each.neverCame,
					rttMs: summarise(each.rtt),
					inputToStateMs: summarise(each.inputToState),
				},
			]),
		),
	};
	if (link.open) {
		void link.send(JSON.stringify(report));
		say("Done. The Host has the results.");
	} else say("The connection to the Host was lost.");
};

export { runGuest };
