import { type Difficulty, createBots } from "./bots";
import { createRandom } from "./random";
import { type MatchMap, type MatchSetup, createSimulation } from "./simulation";
import type { HeroClass, HeroInput, MatchEvent, MatchState, Team } from "./state";

const CLASSES: readonly HeroClass[] = ["knight", "archer", "mage"];
const TEAMS: readonly Team[] = ["blue", "red"];

/** A Hero of every class for both teams, at their spawns, with ids from 0. */
export const placeTeams = ({ teams }: MatchMap): MatchSetup["heroes"] =>
	TEAMS.flatMap((team, teamIndex) =>
		CLASSES.map((heroClass, index) => {
			const { spawns } = teams[team];
			const spawn = spawns[index % spawns.length];
			if (!spawn) throw new Error(`${team} has no spawn`);
			const id = teamIndex * CLASSES.length + index;
			return { id, team, heroClass, ...spawn };
		}),
	);

export type BotStep = {
	before: MatchState;
	inputs: Readonly<Record<number, HeroInput>>;
	after: MatchState;
	events: readonly MatchEvent[];
};

/**
 * Prepares matches between six bots, without any graphics or waiting. `play`
 * returns how one ended. The same seed and levels always give the same match.
 */
export const createBotMatches = (map: MatchMap) => {
	const simulation = createSimulation(map);
	const bots = createBots(map);
	return {
		play: ({
			seed,
			levels,
			onStep,
		}: {
			seed: number;
			levels: Record<Team, Difficulty>;
			/** Told about every step, to watch or measure the match. */
			onStep?: (step: BotStep) => void;
		}): MatchState => {
			const rng = createRandom(seed);
			let state = simulation.start({ seed, heroes: placeTeams(map) });
			while (!state.result) {
				const before = state;
				const inputs: Record<number, HeroInput> = {};
				for (const { id, team } of before.heroes) {
					inputs[id] = bots.chooseInput(before, id, levels[team], rng);
				}
				const { state: after, events } = simulation.step(before, inputs);
				state = after;
				onStep?.({ before, inputs, after, events });
			}
			return state;
		},
	};
};
