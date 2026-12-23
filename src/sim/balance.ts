/**
 * Every number of the game's rules, in one place for tuning. Distances are in
 * pixels, times in seconds, speeds in pixels per second and angles in degrees.
 */
export const balance = {
	match: {
		/** When a match ends at the latest. */
		length: 720,
	},
	hero: {
		speed: 150,
		/** How much of that speed is left during an attack. */
		attackingSpeed: 0.6,
		/** From the start of an attack to its hit or shot. */
		hitDelay: 0.25,
		/** The part of the maximum health that comes back per second in base. */
		healing: 0.1,
		/** Rises evenly from the start of a match to its end. */
		respawnTime: { atStart: 5, atEnd: 20 },
		/**
		 * The part of a Hero that walls stop, measured from its position, which
		 * is the middle of its 64 px sprite. It ends at the feet, so the head and
		 * shoulders overlap a wall behind the Hero.
		 */
		body: { left: -16, right: 16, top: 0, bottom: 32 },
		/** The part of a Hero that shots hit, measured the same way. */
		target: { left: -16, right: 16, top: -20, bottom: 30 },
	},
	knight: {
		health: 700,
		damage: 60,
		/** From the start of one attack to the next. */
		attackTime: 0.8,
		/** From the Knight's position to the enemy's. */
		range: 70,
		/** How wide a swing is, with the aim in the middle. */
		arc: 100,
	},
	archer: {
		health: 450,
		damage: 50,
		attackTime: 1,
		/** How far an arrow flies, from the Archer's position. */
		range: 350,
	},
	mage: {
		health: 400,
		damage: 45,
		attackTime: 1.1,
		/** How far a magic bolt flies, from the Mage's position. */
		range: 280,
	},
	arrow: {
		speed: 400,
		/** How far from the Archer an arrow appears. */
		startDistance: 32,
	},
	bolt: {
		speed: 400,
		/** How far from the Mage a bolt appears. */
		startDistance: 32,
	},
} as const;
