/**
 * The next random number, from 0 up to but not including 1. The generator
 * (mulberry32) lives in the match state as one integer and moves on in place,
 * so only call this on a state that is being built.
 */
export const nextRandom = (state: { random: number }): number => {
	state.random = (state.random + 0x6d2b79f5) | 0;
	let mixed = state.random;
	mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
	mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
	return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
};

/** Random numbers from a seed, for whoever has no match state to keep them in. */
export const createRandom = (seed: number): (() => number) => {
	const generator = { random: seed | 0 };
	return () => nextRandom(generator);
};
