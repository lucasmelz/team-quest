import { type Difficulty, createBots } from "./bots";
import { createRandom } from "./random";
import { type Seat, placeHeroes } from "./seats";
import { type MatchMap, createSimulation } from "./simulation";
import type { HeroInput, MatchEvent, MatchState, Team } from "./state";

export type BotStep = {
	before: MatchState;
	inputs: Readonly<Record<number, HeroInput>>;
	after: MatchState;
	events: readonly MatchEvent[];
};

/**
 * Prepares matches between bots, without any graphics or waiting. `play` returns
 * how one ended. The same seed, levels and Seats always give the same match.
 */
export const createBotMatches = (map: MatchMap) => {
	const simulation = createSimulation(map);
	const bots = createBots(map);
	return {
		play: ({
			seed,
			levels,
			seats,
			onStep,
		}: {
			seed: number;
			levels: Record<Team, Difficulty>;
			/** All six, unless it says otherwise. */
			seats?: readonly Seat[];
			/** Told about every step, to watch or measure the match. */
			onStep?: (step: BotStep) => void;
		}): MatchState => {
			const rng = createRandom(seed);
			let state = simulation.start({ seed, heroes: placeHeroes(map, seats) });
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
