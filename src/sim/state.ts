import type { Rect } from "./tileGrid";

export type HeroClass = "knight" | "archer" | "mage";

/** Moves a Hero quickly in a straight line. */
export type DashAbility = "charge" | "roll";
/** Takes the place of an attack, with the same wait before it shoots. */
export type ShotAbility = "volley" | "fireball";
export type Ability = DashAbility | ShotAbility | "guard" | "frost";
/** Each class has one ability on each of these. */
export type AbilityKey = "q" | "e";

/**
 * Something that a Hero or minion suffers or enjoys for a while. `remaining` is
 * in steps, and always more than 0. `amount` is the part that is taken off, from
 * 0 to 1. See `effects.ts` for how several of them work together.
 */
export type Effect =
	/** Can't move, attack or use abilities. */
	| { kind: "stun"; remaining: number }
	/** Walks more slowly. Dashes are as fast as ever. */
	| { kind: "slow"; amount: number; remaining: number }
	/** Takes less damage. */
	| { kind: "damage-reduction"; amount: number; remaining: number };

/** Blue starts on the left of the map, Red on the right. */
export type Team = "blue" | "red";

/** What a Hero can buy better versions of. */
export type GearSlot = "weapon" | "armour" | "boots";
/** How good a piece of gear is. Everyone starts with 0. */
export type Tier = 0 | 1 | 2 | 3;
export type Gear = Readonly<Record<GearSlot, Tier>>;

/** What one Hero does in one step, whoever or whatever decides it. */
export type HeroInput = {
	/** -1 is left, 1 is right. */
	moveX: -1 | 0 | 1;
	/** -1 is up, 1 is down. */
	moveY: -1 | 0 | 1;
	/** In radians: 0 is right, and a quarter turn (π/2) is down. */
	aim: number;
	buttons: { attack: boolean } & Record<AbilityKey, boolean>;
	/**
	 * Buys the next tier for one slot. Nothing happens outside the Hero's base or
	 * without enough gold.
	 */
	buy?: GearSlot | undefined;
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
	/**
	 * `elapsed` is in steps. `aim` stays as it was when the attack began.
	 * `ability` is what it shoots instead of a plain attack, if anything.
	 */
	attack: { elapsed: number; aim: number; ability: ShotAbility | null } | null;
	/**
	 * `elapsed` is in steps, and `angle` in radians. `passed` is every enemy
	 * minion that a Charge has already hurt on its way.
	 */
	dash: {
		ability: DashAbility;
		angle: number;
		elapsed: number;
		passed: readonly number[];
	} | null;
	/** Steps until it can use each ability again. They go on after death. */
	cooldowns: Readonly<Record<AbilityKey, number>>;
	effects: readonly Effect[];
	/** Not always a whole number. It is 0 only for a dead Hero. */
	health: number;
	/** Both are in steps. The Hero respawns when `elapsed` reaches `duration`. */
	death: { elapsed: number; duration: number } | null;
	/** Always a whole number. */
	gold: number;
	gear: Gear;
	/** How many enemy Heroes it killed, and how often it died itself. */
	kills: number;
	deaths: number;
	/** All the health it took from Heroes, minions and buildings. */
	damage: number;
};

export type MinionKind = "melee" | "ranged";

export type MinionState = {
	/** No Hero and no other minion of the match ever has the same one. */
	id: number;
	team: Team;
	kind: MinionKind;
	/** Like a Hero's: at chest height, 32 px above the feet. */
	x: number;
	y: number;
	moving: boolean;
	/** Where it walks or attacks, in radians. */
	aim: number;
	/** How far to the right of the lane's line it walks, seen from its Core. */
	laneOffset: number;
	/** Multiplies its health and damage. It depends on when the minion came. */
	strength: number;
	/** Always more than 0. A minion without health is gone. */
	health: number;
	/** Steps until it can attack again. */
	cooldown: number;
	effects: readonly Effect[];
};

export type BuildingKind = "tower" | "core";

export type BuildingState = {
	/** No Hero and no minion of the match ever has the same one. */
	id: number;
	team: Team;
	kind: BuildingKind;
	/** What it stands on. It stays blocked by the ruins of a fallen building. */
	ground: Rect;
	/** It is 0 only for a fallen building. */
	health: number;
	/** Steps until a Tower can attack again. */
	cooldown: number;
	/**
	 * Whom a Tower attacks. It is `provoked` by a Hero who hit an ally of the
	 * Tower, and then doesn't look for another target. A Core never has one.
	 */
	target: { id: number; provoked: boolean } | null;
};

/** What decides a match, from the first to the last. `kills` is the score. */
export type Tiebreak = "core-health" | "tower-health" | "kills";

export type MatchResult = {
	/** Whether a Core fell, or both at once, or the time ran out. */
	end: "core" | "time";
} & (
	| { winner: Team; decidedBy: Tiebreak }
	/** A draw. */
	| { winner: null; decidedBy: null }
);

/**
 * An Archer shoots arrows, a Mage magic bolts and fireballs, and a ranged minion
 * orbs.
 */
export type ShotKind = "arrow" | "bolt" | "fireball" | "orb";

/** Anything shot, while it is in flight. */
export type ShotState = {
	id: number;
	kind: ShotKind;
	/** The Hero or minion that shot it. */
	attackerId: number;
	team: Team;
	damage: number;
	x: number;
	y: number;
	angle: number;
	/** How far it is from where the attacker stood when it was shot. */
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
	nextMinionId: number;
	heroes: readonly HeroState[];
	minions: readonly MinionState[];
	shots: readonly ShotState[];
	/** A Tower and a Core for each team, unless the map has none. */
	buildings: readonly BuildingState[];
	/** Nothing changes any more once there is one. */
	result: MatchResult | null;
};

/**
 * Something that happened during a step, for sounds and effects. Attackers and
 * killers are Heroes, minions or Towers.
 */
export type MatchEvent =
	| { type: "attack-started"; heroId: number }
	| { type: "ability-used"; heroId: number; ability: Ability }
	| { type: "shot-fired"; attackerId: number; shotId: number }
	/** At the place where a fireball ended, whether or not it hit anyone. */
	| {
			type: "fireball-exploded";
			attackerId: number;
			shotId: number;
			x: number;
			y: number;
	  }
	| { type: "hero-hit"; heroId: number; attackerId: number; damage: number }
	| { type: "hero-died"; heroId: number; killerId: number }
	| { type: "hero-respawned"; heroId: number }
	| { type: "gear-bought"; heroId: number; slot: GearSlot; tier: Tier }
	| { type: "minion-hit"; minionId: number; attackerId: number; damage: number }
	| { type: "minion-died"; minionId: number; killerId: number }
	| {
			type: "building-hit";
			buildingId: number;
			attackerId: number;
			damage: number;
	  }
	| { type: "building-destroyed"; buildingId: number; killerId: number }
	| { type: "match-ended"; result: MatchResult };
