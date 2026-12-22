// Ticks at fixed rates from a Web Worker. Each tick is aimed at start + n *
// interval, so small delays don't add up. When it wakes late it catches up at
// once, unless it is more than `maxCatchUp` ticks behind: then it skips them.

type TimerRequest = { name: string; interval: number }[];
type Tick = {
	name: string;
	/** When the worker sent it, on the clock shared with the page. */
	sentAt: number;
	/** Ticks given up on so far. */
	skipped: number;
};

const maxCatchUp = 5;

const run = (name: string, interval: number) => {
	let next = performance.now() + interval;
	let skipped = 0;
	const wake = () => {
		let now = performance.now();
		const behind = Math.floor((now - next) / interval);
		if (behind > maxCatchUp) {
			skipped += behind;
			next += behind * interval;
		}
		while (next <= now) {
			const tick: Tick = {
				name,
				sentAt: performance.timeOrigin + performance.now(),
				skipped,
			};
			postMessage(tick);
			next += interval;
			now = performance.now();
		}
		setTimeout(wake, Math.max(0, next - now));
	};
	setTimeout(wake, interval);
};

addEventListener("message", ({ data }: MessageEvent<TimerRequest>) => {
	for (const { name, interval } of data) run(name, interval);
});

export type { Tick, TimerRequest };
