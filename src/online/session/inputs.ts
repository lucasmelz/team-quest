import type { GearSlot, HeroInput } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import { INPUTS_PER_MESSAGE } from "../config";
import { createReader, createWriter } from "./bytes";
import type { Clock } from "./clock";

/** A player's input, numbered from 1 so that the Host can tell an older one. */
export type NumberedInput = { number: number; input: HeroInput };

const NUMBER_BYTES = 4;
const INPUT_BYTES = 3;

/**
 * Some inputs with numbers in a row, from the oldest to the newest. Purchases
 * are left out: each is a message of its own, which can't get lost.
 */
export const encodeInputs = (inputs: readonly NumberedInput[]): ArrayBuffer => {
	const to = createWriter(NUMBER_BYTES + INPUT_BYTES * inputs.length);
	to.uint32(inputs[0]?.number ?? 0);
	for (const { input } of inputs) {
		const { moveX, moveY, aim, buttons } = input;
		to.flags(
			moveX < 0,
			moveX > 0,
			moveY < 0,
			moveY > 0,
			buttons.attack,
			buttons.q,
			buttons.e,
		);
		to.angle(aim);
	}
	return to.bytes();
};

/** The inputs in some bytes from another browser, or null if there are none. */
export const decodeInputs = (bytes: unknown): NumberedInput[] | null => {
	if (!(bytes instanceof ArrayBuffer)) return null;
	const count = (bytes.byteLength - NUMBER_BYTES) / INPUT_BYTES;
	if (!Number.isInteger(count) || count < 1 || count > INPUTS_PER_MESSAGE) {
		return null;
	}
	const from = createReader(bytes);
	const first = from.uint32();
	return Array.from({ length: count }, (_, index) => {
		const has = from.flags();
		return {
			number: first + index,
			input: {
				moveX: has(0) ? -1 : has(1) ? 1 : 0,
				moveY: has(2) ? -1 : has(3) ? 1 : 0,
				aim: from.angle(),
				buttons: { attack: has(4), q: has(5), e: has(6) },
			},
		};
	});
};

/**
 * If inputs have waited for this many steps in a row, they come faster than they
 * are needed, and some are left out.
 */
const TRIM_AFTER = 2 * STEPS_PER_SECOND;

/** The most purchases that wait for a step. There are nine in a whole match. */
const WAITING_PURCHASES = 9;

/** Whether the player does anything. Where the mouse points doesn't count. */
const isPress = ({ moveX, moveY, buttons, buy }: HeroInput) =>
	moveX !== 0 ||
	moveY !== 0 ||
	buttons.attack ||
	buttons.q ||
	buttons.e ||
	buy !== undefined;

type Buttons = HeroInput["buttons"];
const either = (one: Buttons, other: Buttons): Buttons => ({
	attack: one.attack || other.attack,
	q: one.q || other.q,
	e: one.e || other.e,
});

/** `pressed` also has the presses of inputs that were left out before it. */
type Waiting = NumberedInput & { pressed: Buttons };

/**
 * What one player wants, between the inputs that come in and the match's steps.
 * Each step takes one input, so that the player's own browser can foresee what
 * comes of it. If none is there in time, the last one goes on.
 */
export const createControls = (
	clock: Clock,
	staleAfter: number,
	/** How many inputs can wait. The oldest ones are left out first. */
	mostWaiting: number,
) => {
	/** From the oldest to the newest. */
	let waiting: readonly Waiting[] = [];
	/** What the last step took. */
	let last: NumberedInput | null = null;
	/** No input up to this number is needed any more. */
	let done = 0;
	/** When the newest input came. */
	let newestAt = -Infinity;
	/** The fewest inputs that were left after a step, since `steps` was 0. */
	let spare = Infinity;
	let steps = 0;
	/** One for each step, from the first to the last. */
	const purchases: GearSlot[] = [];
	/** When any input came last, and when the player last pressed something. */
	let heardAt = clock.now();
	let pressedAt = heardAt;
	const wake = () => {
		heardAt = clock.now();
		pressedAt = heardAt;
	};
	const buy = (slot: GearSlot) => {
		wake();
		if (purchases.length < WAITING_PURCHASES) purchases.push(slot);
	};
	const isStale = () => clock.now() - newestAt > staleAfter;
	/** Leaves the oldest one out. A press in it still counts. */
	const skip = () => {
		const [oldest, next, ...others] = waiting;
		if (!oldest || !next) return;
		done = oldest.number;
		waiting = [
			{ ...next, pressed: either(oldest.pressed, next.pressed) },
			...others,
		];
	};
	/** Forgets those from before a gap. */
	const forget = () => {
		done = waiting.at(-1)?.number ?? done;
		waiting = [];
	};
	return {
		buy,
		/** Counts as a press that does nothing. */
		wake,
		/** For how long no input has come, in ms. */
		silentFor: () => clock.now() - heardAt,
		/** For how long the player has pressed nothing, in ms. */
		idleFor: () => clock.now() - pressedAt,
		/** The number of the last input that a step took, or 0 before the first. */
		get applied() {
			return last?.number ?? 0;
		},
		/** Takes inputs in any order, and each one only once. */
		hear: (inputs: readonly NumberedInput[]) => {
			heardAt = clock.now();
			if (isStale()) forget();
			for (const { number, input } of inputs) {
				const newest = waiting.at(-1)?.number ?? done;
				if (number <= done || waiting.some((each) => each.number === number)) {
					continue;
				}
				if (number > newest) newestAt = clock.now();
				if (input.buy) buy(input.buy);
				if (isPress(input)) wake();
				waiting = [
					...waiting,
					{ number, input, pressed: input.buttons },
				].sort((one, other) => one.number - other.number);
				while (waiting.length > mostWaiting) skip();
			}
		},
		/** The input for the next step, or nothing from a player who is away. */
		take: (): HeroInput | undefined => {
			if (isStale()) {
				forget();
				return undefined;
			}
			if (steps === TRIM_AFTER) {
				for (let i = 0; i < spare; i++) skip();
				steps = 0;
				spare = Infinity;
			}
			const [next, ...others] = waiting;
			waiting = others;
			steps++;
			spare = Math.min(spare, waiting.length);
			if (next) {
				last = next;
				done = next.number;
			}
			if (!last) return undefined;
			const { input } = last;
			return {
				...input,
				buttons: next?.pressed ?? input.buttons,
				buy: purchases.shift(),
			};
		},
	};
};
export type Controls = ReturnType<typeof createControls>;
