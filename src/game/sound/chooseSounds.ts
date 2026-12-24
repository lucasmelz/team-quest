import { middleOf } from "../../sim/buildings";
import type { HeroClass, MatchEvent, MatchState } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import { type SoundName, soundVolumes } from "./sounds";

// Which sounds to play for what happened in a match, and how loud. Nothing here
// makes a sound, so that all of it can be tested.

/** In map pixels. Everyone sees 480 px to either side of their Hero. */
const DISTANCE = { full: 120, silent: 900 };

/** Below this, nobody would hear it. */
const QUIETEST = 0.01;

/** How loud a purchase is for everyone but the buyer. */
const OTHERS_PURCHASE = 0.3;

/**
 * After a gap of this many steps, such as from a hidden tab or a lost
 * connection, what happened meanwhile is too old to be heard.
 */
const LATE_STEPS = 15;

/** From the end of a match to its fanfare, in seconds: first, the Core falls. */
const RESULT_DELAY = 0.6;

/** What matters most is heard even if a lot is going on. */
const RANK = { others: 0, own: 1, everyone: 2 } as const;
type Rank = (typeof RANK)[keyof typeof RANK];

/** For each rank, how soon the same sound can start again, in seconds. */
const REPEAT_AFTER: Record<Rank, number> = { 0: 0.15, 1: 0.06, 2: 0.06 };

/** For each rank, how many sounds can play at once, itself included. */
const MOST_AT_ONCE: Record<Rank, number> = { 0: 6, 1: 10, 2: 14 };

const ATTACKS = {
	knight: "swing",
	archer: "bow",
	mage: "bolt",
} as const satisfies Record<HeroClass, SoundName>;

export type Sound = {
	name: SoundName;
	/** From 0 to 1. */
	volume: number;
	rank: Rank;
	/** In seconds. */
	delay: number;
};

/** A sound that was started, with times in seconds. */
export type PlayingSound = Pick<Sound, "name" | "rank"> & {
	start: number;
	end: number;
};

type Moment = {
	/** The state that was shown last, or null if this is the first. */
	before: MatchState | null;
	/** The state in which the events are shown. */
	state: MatchState;
	/** The player's own Hero, which hears it all. */
	playerId: number;
};

/** What an event sounds like, or null if it makes no sound. */
const soundOf = (
	event: MatchEvent,
	{ before, state, playerId }: Moment,
): Sound | null => {
	const listener = state.heroes.find(({ id }) => id === playerId);
	if (!listener) return null;

	const heard = (
		name: SoundName,
		place: Point | undefined,
		/** The ids of those who did it, or to whom it was done. */
		involved: readonly number[],
		volume = 1,
	): Sound | null => {
		if (!place) return null;
		const distance = Math.hypot(place.x - listener.x, place.y - listener.y);
		const { full, silent } = DISTANCE;
		const near = Math.min(Math.max((silent - distance) / (silent - full), 0), 1);
		return {
			name,
			// Squared, because ears hear a sound with half the volume as more than
			// half as loud.
			volume: soundVolumes[name] * volume * near ** 2,
			rank: involved.includes(playerId) ? RANK.own : RANK.others,
			delay: 0,
		};
	};
	const everywhere = (name: SoundName, delay = 0): Sound => ({
		name,
		volume: soundVolumes[name],
		rank: RANK.everyone,
		delay,
	});
	const hero = (heroId: number) => state.heroes.find(({ id }) => id === heroId);
	/** Also one that has just died, and so is only in the state before. */
	const minion = (minionId: number) =>
		[...state.minions, ...(before?.minions ?? [])].find(
			({ id }) => id === minionId,
		);
	const building = (buildingId: number) =>
		state.buildings.find(({ id }) => id === buildingId);

	switch (event.type) {
		case "attack-started": {
			const attacker = hero(event.heroId);
			if (!attacker) return null;
			return heard(ATTACKS[attacker.heroClass], attacker, [event.heroId]);
		}
		case "ability-used":
			return heard(event.ability, hero(event.heroId), [event.heroId]);
		case "fireball-exploded":
			return heard("explosion", event, [event.attackerId]);
		case "hero-hit": {
			const { heroId, attackerId } = event;
			return heard("hero-hit", hero(heroId), [heroId, attackerId]);
		}
		case "hero-died": {
			const { heroId, killerId } = event;
			return heard("hero-death", hero(heroId), [heroId, killerId]);
		}
		case "gear-bought": {
			const { heroId } = event;
			const volume = heroId === playerId ? 1 : OTHERS_PURCHASE;
			return heard("purchase", hero(heroId), [heroId], volume);
		}
		case "minion-hit":
			return heard("minion-hit", minion(event.minionId), [event.attackerId]);
		case "minion-died":
			return heard("minion-death", minion(event.minionId), [event.killerId]);
		case "building-hit": {
			const hit = building(event.buildingId);
			return heard("building-hit", hit && middleOf(hit), [event.attackerId]);
		}
		case "building-destroyed": {
			const fallen = building(event.buildingId);
			return fallen
				? everywhere(fallen.kind === "core" ? "core-fall" : "tower-fall")
				: null;
		}
		case "match-ended": {
			const { winner } = event.result;
			const name =
				winner === null ? "draw" : winner === listener.team ? "win" : "defeat";
			return everywhere(name, RESULT_DELAY);
		}
		// It is part of the sound of the attack or ability that it belongs to.
		case "shot-fired":
		case "hero-respawned":
			return null;
	}
};

/** Everything that the player could hear of some events, in any number. */
export const soundsOf = (
	events: readonly MatchEvent[],
	moment: Moment,
): Sound[] => {
	const { before, state } = moment;
	const passed = before ? state.step - before.step : -1;
	const isLate = passed < 0 || passed > LATE_STEPS;
	return events
		.filter(({ type }) => !isLate || type === "match-ended")
		.flatMap((event) => soundOf(event, moment) ?? [])
		.filter(({ volume }) => volume >= QUIETEST);
};

/**
 * Which of some sounds to start at time `now`, in seconds, next to the ones that
 * are playing. It leaves out what would only add noise: the same sound again
 * right away, and the least important ones when there are too many.
 */
export const chooseSounds = (
	sounds: readonly Sound[],
	playing: readonly PlayingSound[],
	now: number,
): Sound[] => {
	const all = playing.filter(({ end }) => end > now);
	const chosen: Sound[] = [];
	const byImportance = [...sounds].sort(
		(a, b) => b.rank - a.rank || b.volume - a.volume,
	);
	for (const sound of byImportance) {
		const { name, rank } = sound;
		if (all.length >= MOST_AT_ONCE[rank]) continue;
		// What a player does is heard, even right after someone else did the same.
		const isRepeated = all.some(
			(other) =>
				other.name === name &&
				other.rank >= rank &&
				now - other.start < REPEAT_AFTER[rank],
		);
		if (isRepeated) continue;
		chosen.push(sound);
		all.push({ name, rank, start: now, end: Infinity });
	}
	return chosen;
};
