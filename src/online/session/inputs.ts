import type { GearSlot, HeroInput } from "../../sim/state";
import { createReader, createWriter } from "./bytes";
import type { Clock } from "./clock";

/** A player's input, numbered from 1 so that the Host can tell an older one. */
export type NumberedInput = { number: number; input: HeroInput };

const INPUT_BYTES = 7;

/** Purchases are left out: each is a message of its own, which can't get lost. */
export const encodeInput = ({ number, input }: NumberedInput): ArrayBuffer => {
	const { moveX, moveY, aim, buttons } = input;
	const to = createWriter(INPUT_BYTES);
	to.uint32(number);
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
	return to.bytes();
};

/** The input in some bytes from another browser, or null if it is none. */
export const decodeInput = (bytes: unknown): NumberedInput | null => {
	if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== INPUT_BYTES) {
		return null;
	}
	const from = createReader(bytes);
	const number = from.uint32();
	const has = from.flags();
	return {
		number,
		input: {
			moveX: has(0) ? -1 : has(1) ? 1 : 0,
			moveY: has(2) ? -1 : has(3) ? 1 : 0,
			aim: from.angle(),
			buttons: { attack: has(4), q: has(5), e: has(6) },
		},
	};
};

/** A press in an input that is late by more than this many no longer counts. */
const LATE_PRESSES = 15;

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

/** What one player wants, between the inputs that come in and the match's steps. */
export const createControls = (clock: Clock, staleAfter: number) => {
	let newest: { number: number; input: HeroInput; at: number } | null = null;
	let pressed = { attack: false, q: false, e: false };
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
	return {
		buy,
		/** Counts as a press that does nothing. */
		wake,
		/** For how long no input has come, in ms. */
		silentFor: () => clock.now() - heardAt,
		/** For how long the player has pressed nothing, in ms. */
		idleFor: () => clock.now() - pressedAt,
		hear: ({ number, input }: NumberedInput) => {
			const behind = (newest?.number ?? 0) - number;
			if (input.buy) buy(input.buy);
			if (behind > LATE_PRESSES) return;
			heardAt = clock.now();
			if (isPress(input)) wake();
			const { attack, q, e } = input.buttons;
			// So a short press counts even if a newer input came before the step.
			pressed = {
				attack: pressed.attack || attack,
				q: pressed.q || q,
				e: pressed.e || e,
			};
			if (behind < 0) newest = { number, input, at: clock.now() };
		},
		/** The input for the next step, or nothing from a player who is away. */
		take: (): HeroInput | undefined => {
			const { attack, q, e } = pressed;
			pressed = { attack: false, q: false, e: false };
			if (!newest || clock.now() - newest.at > staleAfter) return undefined;
			const { input } = newest;
			return {
				...input,
				buttons: {
					attack: attack || input.buttons.attack,
					q: q || input.buttons.q,
					e: e || input.buttons.e,
				},
				buy: purchases.shift(),
			};
		},
	};
};
export type Controls = ReturnType<typeof createControls>;
