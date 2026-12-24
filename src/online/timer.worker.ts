// Ticks once for every step of a match. Browsers slow down the timers of a
// hidden page, but not those of its workers.
import { STEPS_PER_SECOND } from "../sim/time";

const INTERVAL = 1000 / STEPS_PER_SECOND;
/** If it wakes up late, it makes up for at most this many ticks. */
const MOST_AT_ONCE = 5;

/** Each tick has its own time, so that small delays don't add up. */
let next = performance.now() + INTERVAL;

const wake = () => {
	const behind = Math.floor((performance.now() - next) / INTERVAL);
	if (behind >= MOST_AT_ONCE) next += (behind - MOST_AT_ONCE + 1) * INTERVAL;
	while (next <= performance.now()) {
		postMessage(null);
		next += INTERVAL;
	}
	setTimeout(wake, next - performance.now());
};
setTimeout(wake, INTERVAL);
