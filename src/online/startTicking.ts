import type { StartTicking } from "./session/clock";

/** Ticks from a Web Worker, so that a match goes on while its tab is hidden. */
export const startTicking: StartTicking = (onTick) => {
	const worker = new Worker(new URL("./timer.worker.ts", import.meta.url), {
		type: "module",
	});
	let isStopped = false;
	worker.onmessage = () => {
		// One may still have been on its way.
		if (!isStopped) onTick();
	};
	return () => {
		isStopped = true;
		worker.terminate();
	};
};
