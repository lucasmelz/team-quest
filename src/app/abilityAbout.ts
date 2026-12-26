import { balance } from "../sim/balance";
import type { Ability } from "../sim/state";

const { guard } = balance.knight;
const guarded = Math.round(guard.reduction * 100);

/** What each ability does, in a few words. */
export const abilityAbout: Record<Ability, string> = {
	charge: "Dash and stun an enemy Hero",
	guard: `Take ${guarded}% less damage`,
	volley: "Shoot five arrows in a fan",
	roll: "Dive out of danger",
	fireball: "Explodes and hurts a group",
	frost: "Hurt and slow enemies near you",
};

const AIM = "Tap to aim at the nearest, or drag and let go.";

/** The same for a phone, and how to use it there. */
export const abilityAboutTouch: Record<Ability, string> = {
	charge: `Dash and stun a Hero. ${AIM}`,
	guard: `Tap to take ${guarded}% less damage for ${guard.time} seconds.`,
	volley: `Five arrows in a fan. ${AIM}`,
	roll: "Tap to dive out of danger, the way you walk.",
	fireball: `Hurts a group. ${AIM}`,
	frost: "Tap to hurt and slow the enemies near you.",
};
