/**
 * Every number of the game's rules, in one place for tuning. Distances are in
 * pixels, times in seconds and speeds in pixels per second.
 */
export const balance = {
	hero: {
		speed: 150,
		/**
		 * The part of a Hero that walls stop, measured from its position, which
		 * is the middle of its 64 px sprite. It ends at the feet, so the head and
		 * shoulders overlap a wall behind the Hero.
		 */
		body: { left: -16, right: 16, top: 0, bottom: 32 },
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
