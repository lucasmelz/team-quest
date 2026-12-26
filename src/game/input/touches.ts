import type { Point } from "../../sim/tileGrid";

/**
 * Something on the screen that follows one touch at a time. The `id` is the
 * `pointerId`, so that two thumbs never get mixed up, and places are in CSS
 * pixels. A touch that it doesn't follow changes nothing.
 */
export type TouchTarget = {
	down: (id: number, at: Point) => void;
	move: (id: number, at: Point) => void;
	/** The player lifted the thumb. */
	up: (id: number) => void;
	/** The browser took the touch away, such as for a call. */
	cancel: (id: number) => void;
	/** Forgets the touch, whichever it is, as if it had been cancelled. */
	letGo: () => void;
};
