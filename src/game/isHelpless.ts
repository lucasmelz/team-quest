import { hasEffect } from "../sim/effects";
import type { HeroState } from "../sim/state";

/** Whether a Hero can't attack or use an ability, whatever the player does. */
export const isHelpless = (hero: HeroState) =>
	hero.death !== null || hasEffect(hero, "stun");
