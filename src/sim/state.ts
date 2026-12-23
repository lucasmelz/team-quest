export type HeroClass = "knight" | "archer" | "mage";

/** Blue starts on the left of the map, Red on the right. */
export type Team = "blue" | "red";

/** What one Hero does in one step, whoever or whatever decides it. */
export type HeroInput = {
	/** -1 is left, 1 is right. */
	moveX: -1 | 0 | 1;
	/** -1 is up, 1 is down. */
	moveY: -1 | 0 | 1;
	/** In radians: 0 is right, and a quarter turn (π/2) is down. */
	aim: number;
	buttons: { attack: boolean };
};

/** Inputs by Hero id. A Hero without one stands still. */
export type HeroInputs = Readonly<Record<number, HeroInput | undefined>>;

export type HeroState = {
	id: number;
	team: Team;
	heroClass: HeroClass;
	/** The middle of the Hero's sprite, in map pixels. */
	x: number;
	y: number;
	/** Trying to walk, even if a wall is in the way. */
	moving: boolean;
	aim: number;
	/** `elapsed` is in steps. `aim` stays as it was when the attack began. */
	attack: { elapsed: number; aim: number } | null;
	/** Not always a whole number. It is 0 only for a dead Hero. */
	health: number;
	/** Both are in steps. The Hero respawns when `elapsed` reaches `duration`. */
	death: { elapsed: number; duration: number } | null;
};

/** What flies: an Archer shoots arrows, and a Mage magic bolts. */
export type ShotKind = "arrow" | "bolt";

/** An arrow or bolt in flight. */
export type ShotState = {
	id: number;
	kind: ShotKind;
	heroId: number;
	team: Team;
	x: number;
	y: number;
	angle: number;
	/** How far it is from where the Hero stood when it was shot. */
	travelled: number;
};

/**
 * Everything about a match that changes. It is plain data, so it can be saved
 * or sent as JSON and carried on from there.
 */
export type MatchState = {
	step: number;
	/** The random generator. See `nextRandom`. */
	random: number;
	nextShotId: number;
	heroes: readonly HeroState[];
	shots: readonly ShotState[];
};

/** Something that happened during a step, for sounds and effects. */
export type MatchEvent =
	| { type: "attack-started"; heroId: number }
	| { type: "shot-fired"; heroId: number; shotId: number }
	| { type: "hero-hit"; heroId: number; attackerId: number; damage: number }
	| { type: "hero-died"; heroId: number; killerId: number }
	| { type: "hero-respawned"; heroId: number };
