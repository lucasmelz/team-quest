import type { Effect } from "./state";
import { STEPS_PER_SECOND } from "./time";

type Affected = { effects: readonly Effect[] };

/** An effect that lasts for some seconds from now. */
export const stun = (seconds: number): Effect => ({
	kind: "stun",
	remaining: Math.round(seconds * STEPS_PER_SECOND),
});
export const slow = (amount: number, seconds: number): Effect => ({
	kind: "slow",
	amount,
	remaining: Math.round(seconds * STEPS_PER_SECOND),
});
export const damageReduction = (amount: number, seconds: number): Effect => ({
	kind: "damage-reduction",
	amount,
	remaining: Math.round(seconds * STEPS_PER_SECOND),
});

export const hasEffect = ({ effects }: Affected, kind: Effect["kind"]) =>
	effects.some((effect) => effect.kind === kind);

/**
 * What is left of a speed or of damage. Effects of one kind don't add up: only
 * the strongest counts, and a weaker one that lasts longer takes over after it.
 */
const factor = (
	{ effects }: Affected,
	kind: "slow" | "damage-reduction",
): number =>
	1 -
	effects.reduce(
		(most, effect) =>
			effect.kind === kind ? Math.max(most, effect.amount) : most,
		0,
	);

export const speedFactor = (affected: Affected) => factor(affected, "slow");
export const damageFactor = (affected: Affected) =>
	factor(affected, "damage-reduction");

/** The effects after one more step, without those that have run out. */
export const nextEffects = ({ effects }: Affected): readonly Effect[] =>
	effects.flatMap((effect) =>
		effect.remaining > 1
			? [{ ...effect, remaining: effect.remaining - 1 }]
			: [],
	);
