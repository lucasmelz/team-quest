/**
 * Every number of the game's rules, in one place for tuning. Distances are in
 * pixels, times in seconds, speeds in pixels per second and angles in degrees.
 */
export const balance = {
	match: {
		/** When a match ends at the latest. Whoever is ahead then wins. */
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
		/**
		 * Dashes through minions up to the first enemy Hero. All of them take the
		 * damage, and the Hero is stunned.
		 */
		charge: { distance: 160, time: 0.25, damage: 60, stun: 0.75, cooldown: 8 },
		/** `reduction` is the part of all damage that the Knight doesn't take. */
		guard: { reduction: 0.6, time: 3, cooldown: 12 },
	},
	archer: {
		health: 450,
		damage: 50,
		attackTime: 1,
		/** How far an arrow flies, from the Archer's position. */
		range: 350,
		/** `arc` is from the first arrow to the last, with the aim in the middle. */
		volley: { arrows: 5, arc: 40, damage: 30, cooldown: 8 },
		roll: { distance: 140, time: 0.25, cooldown: 7 },
	},
	mage: {
		health: 400,
		damage: 45,
		attackTime: 1.1,
		/** How far a magic bolt flies, from the Mage's position. */
		range: 280,
		/** Explodes at the end of its way. `radius` is how far that reaches. */
		fireball: { damage: 110, range: 350, radius: 80, cooldown: 8 },
		/** `slow` is the part of their speed that enemies around the Mage lose. */
		frost: { damage: 30, slow: 0.4, time: 3, radius: 140, cooldown: 12 },
	},
	gold: {
		/** Everyone gets this, even the dead. */
		perSecond: 1.5,
		/** For an enemy minion, to every Hero within reach, whoever killed it. */
		minion: 20,
		/** For an enemy Hero, to the Hero who killed it. */
		kill: 150,
		/** To each teammate of that Hero within reach. */
		assist: 75,
		/** For the enemy Tower, to the whole team, wherever they are. */
		tower: 300,
		/** How close a living Hero has to be to where an enemy died. */
		reach: 400,
	},
	gear: {
		/** Of the first, second and third tier, the same in every slot. */
		prices: [250, 500, 900],
		/** What each tier adds, as a part of what the class has without gear. */
		weapon: { damage: 0.15 },
		armour: { health: 0.12 },
		boots: { speed: 0.05 },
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
	fireball: {
		speed: 400,
		startDistance: 32,
	},
	wave: {
		/** From one wave to the next. The first comes as the match starts. */
		interval: 25,
		/** How many of each kind a team gets. */
		melee: 3,
		ranged: 1,
		/** The most minions that a team can have alive. */
		limit: 20,
		/** How far apart the minions of a wave start and walk. */
		spacing: 40,
	},
	minion: {
		speed: 80,
		/** How often new minions get stronger than the last, and how much. */
		growth: { factor: 1.2, every: 180 },
		/** How far away a minion notices an enemy. */
		sight: 250,
		/** It only runs after enemies who are this close to the lane's line. */
		leash: 200,
		/**
		 * Up to this far from the lane's line, a minion walks on along the lane.
		 * From further away it goes back first. The map must have no walls or
		 * buildings this close to the line.
		 */
		laneWidth: 100,
		/** Measured from its position, like a Hero's. */
		body: { left: -12, right: 12, top: 4, bottom: 28 },
		target: { left: -12, right: 12, top: -8, bottom: 28 },
		melee: {
			health: 250,
			damage: 15,
			attackTime: 1,
			/** Between the two positions, so that the bodies just touch. */
			range: 36,
		},
		ranged: {
			health: 150,
			damage: 20,
			attackTime: 1.2,
			range: 250,
		},
	},
	/** What a ranged minion shoots. */
	orb: {
		speed: 300,
		startDistance: 16,
	},
	building: {
		/**
		 * How far inside the edge of its ground fighters aim at a building, so
		 * that they come close to it before they hit it.
		 */
		depth: 12,
	},
	tower: {
		health: 4000,
		damage: 100,
		attackTime: 1,
		/** From the middle of the Tower to the enemy's position. */
		range: 400,
	},
	core: {
		health: 5000,
	},
	/** How the computer plays a Hero. It has the same rules as a player. */
	bot: {
		/** The only differences between the levels. */
		levels: {
			/** For someone who is new to this kind of game. */
			easy: {
				/** From when it could attack to when it does, on average. */
				reactionTime: 1.5,
				/** How far off its aim can be, to either side. */
				aimError: 22,
				/** From when an ability would help to when it uses it, on average. */
				abilityDelay: 12,
			},
			medium: { reactionTime: 0.6, aimError: 12, abilityDelay: 4 },
			difficult: { reactionTime: 0.15, aimError: 4, abilityDelay: 0.5 },
		},
		/** The parts of its health at which it goes home, and leaves again. */
		retreatHealth: 0.3,
		healedHealth: 0.9,
		/** How often it leaves its base by a side path instead of the lane. */
		sidePathChance: 0.25,
		/** How far beyond its own range it goes for an enemy. */
		chase: 300,
		/**
		 * How much health the minions in range of an enemy Tower need together
		 * before it goes there with them, and for it to stay.
		 */
		towerCover: { enter: 200, stay: 100 },
		/** What each class buys, one tier at a time. It saves up for the next. */
		purchases: {
			knight: [
				"armour",
				"weapon",
				"armour",
				"boots",
				"weapon",
				"armour",
				"weapon",
				"boots",
				"boots",
			],
			archer: [
				"weapon",
				"boots",
				"weapon",
				"armour",
				"weapon",
				"armour",
				"boots",
				"armour",
				"boots",
			],
			mage: [
				"weapon",
				"armour",
				"weapon",
				"boots",
				"weapon",
				"armour",
				"armour",
				"boots",
				"boots",
			],
		},
	},
} as const;
