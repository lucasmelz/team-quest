import { balance } from "./balance";
import type {
	BuildingKind,
	BuildingState,
	HeroState,
	MatchResult,
	Team,
} from "./state";
import { STEPS_PER_SECOND } from "./time";

/** The last step of a match that no Core ended before. */
export const MATCH_STEPS = balance.match.length * STEPS_PER_SECOND;

/** Less health than this is only rounding, and makes no winner. */
const NOTHING = 0.001;

/**
 * A point for each time that an enemy Hero died, also to a minion or a Tower.
 * A Hero's own `kills` leave those out.
 */
export const teamScore = (heroes: readonly HeroState[], team: Team) =>
	heroes
		.filter((hero) => hero.team !== team)
		.reduce((sum, { deaths }) => sum + deaths, 0);

/** The result of a match after the given step, or nothing if it goes on. */
export const resultOf = (
	step: number,
	heroes: readonly HeroState[],
	buildings: readonly BuildingState[],
): MatchResult | null => {
	const coreFell = buildings.some(
		({ kind, health }) => kind === "core" && health <= 0,
	);
	if (!coreFell && step < MATCH_STEPS) return null;
	const end = coreFell ? "core" : "time";

	const healthOf = (kind: BuildingKind) => (team: Team) =>
		buildings.find(
			(building) => building.kind === kind && building.team === team,
		)?.health ?? 0;
	// If one Core fell, the other one has more health.
	for (const [decidedBy, of] of [
		["core-health", healthOf("core")],
		["tower-health", healthOf("tower")],
		["kills", (team: Team) => teamScore(heroes, team)],
	] as const) {
		const lead = of("blue") - of("red");
		if (Math.abs(lead) < NOTHING) continue;
		return { end, winner: lead > 0 ? "blue" : "red", decidedBy };
	}
	return { end, winner: null, decidedBy: null };
};
