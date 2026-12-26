// How a character that was just hit looks. Nothing here draws, so that all of it
// can be tested. All times are in milliseconds.

/** How long the character is all white. */
const WHITE_MS = 50;
/** When its white border begins to fade, and when that is gone. */
const BORDER_FADE = { start: 50, end: 150 };

/**
 * Whoever is hit all the time is all white only this often, and has just the
 * border for the hits in between. More than three flashes a second could harm
 * some players.
 */
const WHITE_AGAIN_MS = 350;

/** The last hit, and the last one that turned the character white. */
export type Hit = { at: number; whiteAt: number };

/** What a hit at time `now` makes of the one before. */
export const nextHit = (last: Hit | null, now: number): Hit => ({
	at: now,
	whiteAt: last && now - last.whiteAt < WHITE_AGAIN_MS ? last.whiteAt : now,
});

/** `border` is how opaque the border is, from 0 to 1. */
export const hitLook = (hit: Hit | null, now: number) => {
	if (!hit) return { isWhite: false, border: 0 };
	const { start, end } = BORDER_FADE;
	const left = (end - (now - hit.at)) / (end - start);
	return {
		isWhite: now - hit.whiteAt < WHITE_MS,
		border: Math.min(Math.max(left, 0), 1),
	};
};
