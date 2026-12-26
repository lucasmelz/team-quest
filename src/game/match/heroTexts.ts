import { hasEffect } from "../../sim/effects";
import { maxHealth } from "../../sim/gear";
import type { HeroState } from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";

/** What the HUD says about the player's Hero, on a computer and on a phone. */

/** While a bot plays it, because the player is away. */
export const coveredText = {
	what: "A bot is playing for you.",
	todo: "Move or attack to take over.",
};

/** Why the player can't do anything, or null if they can. */
export const whyHelpless = (hero: HeroState) => {
	if (hero.death) {
		const { elapsed, duration } = hero.death;
		const seconds = Math.ceil((duration - elapsed) / STEPS_PER_SECOND);
		return `Respawning in ${seconds}`;
	}
	return hasEffect(hero, "stun") ? "Stunned" : null;
};

/** Rounded up, so that only the dead have none. */
export const healthText = (hero: HeroState) =>
	`${Math.ceil(hero.health)} / ${maxHealth(hero)}`;
