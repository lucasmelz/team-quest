import { balance } from "../../sim/balance";
import { hasEffect } from "../../sim/effects";
import { GEAR_SLOTS } from "../../sim/gear";
import type {
	BuildingState,
	Effect,
	Gear,
	HeroState,
	MatchResult,
	MatchState,
	MinionState,
	ShotState,
	Tier,
} from "../../sim/state";
import { type Reader, type Writer, createReader, createWriter } from "./bytes";

// The state of a match as the Host sends it to Guests. It holds all that they
// see. What only the rules need stays with the Host, and is empty or 0 at a
// Guest: the random generator, the next ids, where minions walk on the lane, who
// shot a shot and how much it hurts, whom a Charge has passed, and how strong an
// effect is and how long it lasts.
//
// Each Guest also gets a few bytes about their own Hero after the state, to move
// it ahead of the Host. See `prediction.ts`.
//
// The match and the step number a state, so a Guest can tell an older one.

const TEAMS = ["blue", "red"] as const;
const CLASSES = ["knight", "archer", "mage"] as const;
const SHOT_ABILITIES = [null, "volley", "fireball"] as const;
const DASH_ABILITIES = ["charge", "roll"] as const;
const MINION_KINDS = ["melee", "ranged"] as const;
const SHOT_KINDS = ["arrow", "bolt", "fireball", "orb"] as const;
const BUILDING_KINDS = ["tower", "core"] as const;
const ENDS = ["core", "time"] as const;
const WINNERS = [null, "blue", "red"] as const;
const TIEBREAKS = [null, "core-health", "tower-health", "kills"] as const;

const EFFECTS: readonly Effect[] = [
	{ kind: "stun", remaining: 1 },
	{ kind: "slow", amount: 0, remaining: 1 },
	{ kind: "damage-reduction", amount: 0, remaining: 1 },
];
const EFFECT_KINDS = EFFECTS.map(({ kind }) => kind);
const effectFlags = (affected: { effects: readonly Effect[] }) =>
	EFFECTS.map(({ kind }) => hasEffect(affected, kind));

/** Sent in place of the id of a Tower's target, if it has none. */
const NOBODY = 0xffff;

/** Match numbers start over after this many. */
const MATCHES = 0x100;

/** The tiers of all three slots fit in one byte, with two bits for each. */
const TIERS = 4;
const writeGear = (to: Writer, gear: Gear) =>
	to.uint8(GEAR_SLOTS.reduce((sum, slot) => sum * TIERS + gear[slot], 0));
const readGear = (from: Reader): Gear => {
	const byte = from.uint8();
	const tierAt = (place: number) =>
		(Math.floor(byte / TIERS ** place) % TIERS) as Tier;
	return { weapon: tierAt(2), armour: tierAt(1), boots: tierAt(0) };
};

const writeHero = (to: Writer, hero: HeroState) => {
	const { attack, dash, death } = hero;
	to.uint8(hero.id);
	to.oneOf(TEAMS, hero.team);
	to.oneOf(CLASSES, hero.heroClass);
	to.flags(
		hero.moving,
		attack !== null,
		dash !== null,
		death !== null,
		...effectFlags(hero),
	);
	to.place(hero);
	to.angle(hero.aim);
	to.health(hero.health);
	to.uint16(hero.cooldowns.q);
	to.uint16(hero.cooldowns.e);
	to.uint16(hero.gold);
	writeGear(to, hero.gear);
	to.uint8(hero.kills);
	to.uint8(hero.deaths);
	to.uint32(hero.damage);
	if (attack) {
		to.uint8(attack.elapsed);
		to.angle(attack.aim);
		to.oneOf(SHOT_ABILITIES, attack.ability);
	}
	if (dash) {
		to.oneOf(DASH_ABILITIES, dash.ability);
		to.angle(dash.angle);
		to.uint8(dash.elapsed);
	}
	if (death) {
		to.uint16(death.elapsed);
		to.uint16(death.duration);
	}
};

const readHero = (from: Reader): HeroState => {
	const id = from.uint8();
	const team = from.oneOf(TEAMS);
	const heroClass = from.oneOf(CLASSES);
	const has = from.flags();
	return {
		id,
		team,
		heroClass,
		moving: has(0),
		effects: EFFECTS.filter((_, index) => has(4 + index)),
		...from.place(),
		aim: from.angle(),
		health: from.health(),
		cooldowns: { q: from.uint16(), e: from.uint16() },
		gold: from.uint16(),
		gear: readGear(from),
		kills: from.uint8(),
		deaths: from.uint8(),
		damage: from.uint32(),
		attack: has(1)
			? {
					elapsed: from.uint8(),
					aim: from.angle(),
					ability: from.oneOf(SHOT_ABILITIES),
				}
			: null,
		dash: has(2)
			? {
					ability: from.oneOf(DASH_ABILITIES),
					angle: from.angle(),
					elapsed: from.uint8(),
					passed: [],
				}
			: null,
		death: has(3) ? { elapsed: from.uint16(), duration: from.uint16() } : null,
	};
};

const { factor: GROWTH } = balance.minion.growth;

const writeMinion = (to: Writer, minion: MinionState) => {
	to.uint16(minion.id);
	to.flags(
		minion.team === "red",
		minion.kind === "ranged",
		minion.moving,
		...effectFlags(minion),
	);
	to.place(minion);
	to.roughAngle(minion.aim);
	// How often minions had become stronger when it came.
	to.uint8(Math.log(minion.strength) / Math.log(GROWTH));
	to.health(minion.health);
	to.uint8(minion.cooldown);
};

const readMinion = (from: Reader): MinionState => {
	const id = from.uint16();
	const has = from.flags();
	return {
		id,
		team: TEAMS[has(0) ? 1 : 0],
		kind: MINION_KINDS[has(1) ? 1 : 0],
		moving: has(2),
		effects: EFFECTS.filter((_, index) => has(3 + index)),
		...from.place(),
		aim: from.roughAngle(),
		laneOffset: 0,
		strength: GROWTH ** from.uint8(),
		health: from.health(),
		cooldown: from.uint8(),
	};
};

const writeShot = (to: Writer, shot: ShotState) => {
	to.uint16(shot.id);
	// Both in one byte, because there can be many shots.
	to.uint8(
		SHOT_KINDS.indexOf(shot.kind) * TEAMS.length + TEAMS.indexOf(shot.team),
	);
	to.place(shot);
	to.roughAngle(shot.angle);
};

const readShot = (from: Reader): ShotState => {
	const id = from.uint16();
	const kindAndTeam = from.uint8();
	const kind = SHOT_KINDS[Math.floor(kindAndTeam / TEAMS.length)];
	if (!kind) throw new RangeError("Not a kind of shot");
	return {
		id,
		kind,
		team: kindAndTeam % TEAMS.length === 0 ? "blue" : "red",
		...from.place(),
		angle: from.roughAngle(),
		attackerId: -1,
		damage: 0,
		travelled: 0,
	};
};

const writeBuilding = (to: Writer, building: BuildingState) => {
	const { ground, target } = building;
	to.uint16(building.id);
	to.oneOf(TEAMS, building.team);
	to.oneOf(BUILDING_KINDS, building.kind);
	to.place(ground);
	to.uint16(ground.width);
	to.uint16(ground.height);
	to.health(building.health);
	to.uint8(building.cooldown);
	to.uint16(target?.id ?? NOBODY);
	to.flags(target?.provoked ?? false);
};

const readBuilding = (from: Reader): BuildingState => {
	const id = from.uint16();
	const team = from.oneOf(TEAMS);
	const kind = from.oneOf(BUILDING_KINDS);
	const ground = {
		...from.place(),
		width: from.uint16(),
		height: from.uint16(),
	};
	const health = from.health();
	const cooldown = from.uint8();
	const targetId = from.uint16();
	const provoked = from.flags()(0);
	const target = targetId === NOBODY ? null : { id: targetId, provoked };
	return { id, team, kind, ground, health, cooldown, target };
};

const writeResult = (to: Writer, result: MatchResult | null) => {
	to.flags(result !== null);
	if (!result) return;
	to.oneOf(ENDS, result.end);
	to.oneOf(WINNERS, result.winner);
	to.oneOf(TIEBREAKS, result.decidedBy);
};

const readResult = (from: Reader): MatchResult | null => {
	if (!from.flags()(0)) return null;
	const end = from.oneOf(ENDS);
	const winner = from.oneOf(WINNERS);
	const decidedBy = from.oneOf(TIEBREAKS);
	return winner && decidedBy
		? { end, winner, decidedBy }
		: { end, winner: null, decidedBy: null };
};

/** Larger than any state, to write into. */
const MOST_BYTES = 0x4000;

export const encodeState = (match: number, state: MatchState): ArrayBuffer => {
	const to = createWriter(MOST_BYTES);
	const writeAll = <T>(
		items: readonly T[],
		write: (to: Writer, item: T) => void,
	) => {
		to.uint8(items.length);
		for (const item of items.slice(0, 0xff)) write(to, item);
	};
	to.uint8(match % MATCHES);
	to.uint16(state.step);
	writeResult(to, state.result);
	writeAll(state.heroes, writeHero);
	writeAll(state.minions, writeMinion);
	writeAll(state.shots, writeShot);
	writeAll(state.buildings, writeBuilding);
	return to.bytes();
};

/** What only the player of a Hero needs to know about it. */
export type OwnHero = {
	/**
	 * The number of the last input of theirs that is in the state, or 0 before
	 * the first. Null while a bot plays.
	 */
	applied: number | null;
	/** With how strong they are and how long they last. */
	effects: readonly Effect[];
};

/** How strong an effect is, is sent in hundredths. */
const AMOUNT_SCALE = 100;

/** Adds what one Guest needs to an encoded state that goes to all of them. */
export const withOwnHero = (
	state: ArrayBuffer,
	{ applied, effects }: OwnHero,
): ArrayBuffer => {
	const to = createWriter(MOST_BYTES);
	to.flags(applied !== null);
	if (applied !== null) {
		to.uint32(applied);
		to.uint8(effects.length);
		for (const effect of effects) {
			to.oneOf(EFFECT_KINDS, effect.kind);
			to.uint8(effect.remaining);
			to.uint8("amount" in effect ? effect.amount * AMOUNT_SCALE : 0);
		}
	}
	const own = to.bytes();
	const both = new Uint8Array(state.byteLength + own.byteLength);
	both.set(new Uint8Array(state));
	both.set(new Uint8Array(own), state.byteLength);
	return both.buffer;
};

const readEffect = (from: Reader): Effect => {
	const kind = from.oneOf(EFFECT_KINDS);
	const remaining = from.uint8();
	const amount = from.uint8() / AMOUNT_SCALE;
	return kind === "stun" ? { kind, remaining } : { kind, amount, remaining };
};

const readOwnHero = (from: Reader): OwnHero =>
	from.flags()(0)
		? {
				applied: from.uint32(),
				effects: Array.from({ length: from.uint8() }, () => readEffect(from)),
			}
		: { applied: null, effects: [] };

/**
 * What a Guest got from `withOwnHero`, or null if it isn't of the given match.
 */
export const decodeForGuest = (
	match: number,
	bytes: ArrayBuffer,
): { state: MatchState; own: OwnHero } | null => {
	const from = createReader(bytes);
	const state = readState(match, from);
	return state && { state, own: readOwnHero(from) };
};

/** The state in some bytes, or null if it isn't one of the given match. */
export const decodeState = (match: number, bytes: ArrayBuffer) =>
	readState(match, createReader(bytes));

const readState = (match: number, from: Reader): MatchState | null => {
	const readAll = <T>(read: (from: Reader) => T): T[] =>
		Array.from({ length: from.uint8() }, () => read(from));
	if (from.uint8() !== match % MATCHES) return null;
	return {
		step: from.uint16(),
		result: readResult(from),
		heroes: readAll(readHero),
		minions: readAll(readMinion),
		shots: readAll(readShot),
		buildings: readAll(readBuilding),
		random: 0,
		nextShotId: 0,
		nextMinionId: 0,
	};
};
