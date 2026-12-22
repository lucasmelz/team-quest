/**
 * Every number of the game's rules, in one place for tuning. Distances are in
 * pixels, times in seconds and speeds in pixels per second.
 */
export const balance = {
	hero: {
		speed: 150,
		/**
		 * The part of a Hero that walls stop, measured from its position, which
		 * is the middle of its 64 px sprite.
		 */
		body: { left: -16, right: 16, top: 16, bottom: 48 },
	},
	knight: {
		/** How long one swing takes. The animation is stretched to fit. */
		attackTime: 6 / 15,
	},
	archer: {
		/** How long one shot takes. The arrow leaves at the end. */
		attackTime: 13 / 15,
	},
	arrow: {
		speed: 400,
		/** Far enough to leave the screen. */
		range: 800,
		/** How far from the Archer an arrow appears. */
		startDistance: 32,
	},
} as const;
