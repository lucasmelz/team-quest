import { balance } from "./balance";
import type {
	BuildingState,
	HeroState,
	MatchEvent,
	MinionState,
} from "./state";
import { STEPS_PER_SECOND } from "./time";
import type { Point } from "./tileGrid";

/** Everyone in the step that the events happened in, the dead included. */
type Scene = {
	heroes: readonly HeroState[];
	minions: readonly MinionState[];
	buildings: readonly BuildingState[];
};

/** All the gold that time alone has brought by the end of a step. */
const overTime = (step: number) =>
	Math.floor((step * balance.gold.perSecond) / STEPS_PER_SECOND);

/** What a Hero earns in one step. It is always a whole number. */
export const goldEarned = (
	hero: HeroState,
	step: number,
	{ heroes, minions, buildings }: Scene,
	events: readonly MatchEvent[],
): number => {
	const { reach, minion, kill, assist, tower } = balance.gold;
	const isEnemy = (other: { team: HeroState["team"] } | undefined) =>
		other !== undefined && other.team !== hero.team;
	const isNear = (place: Point) =>
		!hero.death && Math.hypot(place.x - hero.x, place.y - hero.y) <= reach;

	let gold = overTime(step) - overTime(step - 1);
	for (const event of events) {
		switch (event.type) {
			case "minion-died": {
				const dead = minions.find(({ id }) => id === event.minionId);
				if (dead && isEnemy(dead) && isNear(dead)) gold += minion;
				break;
			}
			case "hero-died": {
				const dead = heroes.find(({ id }) => id === event.heroId);
				if (!dead || !isEnemy(dead)) break;
				if (event.killerId === hero.id) gold += kill;
				// Nobody is paid for what a minion or a Tower did.
				else if (heroes.some(({ id }) => id === event.killerId) && isNear(dead)) {
					gold += assist;
				}
				break;
			}
			case "building-destroyed": {
				const fallen = buildings.find(({ id }) => id === event.buildingId);
				if (fallen?.kind === "tower" && isEnemy(fallen)) gold += tower;
				break;
			}
		}
	}
	return gold;
};
