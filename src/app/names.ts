import type { HeroClass, Team } from "../sim/state";

export const classNames: Record<HeroClass, string> = {
	knight: "Knight",
	archer: "Archer",
	mage: "Mage",
};

export const teamNames: Record<Team, string> = { blue: "Blue", red: "Red" };
