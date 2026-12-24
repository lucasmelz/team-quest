import type { Player } from "../online/session/room";
import type { Difficulty } from "../sim/bots";
import type { TeamSize } from "../sim/seats";
import type { GearSlot, HeroClass, Team } from "../sim/state";

export const classNames: Record<HeroClass, string> = {
	knight: "Knight",
	archer: "Archer",
	mage: "Mage",
};

/** What each class is like to play, in a few words. */
export const classAbout: Record<HeroClass, string> = {
	knight: "Tough, fights up close",
	archer: "Shoots from far away",
	mage: "Fragile, hits groups",
};

/** The bots' levels, from the easiest to the hardest. */
export const DIFFICULTIES = [
	"easy",
	"medium",
	"difficult",
] as const satisfies readonly Difficulty[];

export const difficultyNames: Record<Difficulty, string> = {
	easy: "Easy",
	medium: "Medium",
	difficult: "Difficult",
};

export const gearNames: Record<GearSlot, string> = {
	weapon: "Weapon",
	armour: "Armour",
	boots: "Boots",
};

export const teamNames: Record<Team, string> = { blue: "Blue", red: "Red" };

export const sizeName = (teamSize: TeamSize) => `${teamSize}v${teamSize}`;

/** What to call someone, even if they haven't typed a name. */
export const playerName = ({ id, name }: Pick<Player, "id" | "name">) =>
	name || `Player ${id + 1}`;

/** "One", or "one and another". */
export const joinWords = (words: readonly string[]) => words.join(" and ");
