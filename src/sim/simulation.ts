import { balance } from "./balance";
import type {
	HeroClass,
	HeroInput,
	HeroInputs,
	HeroState,
	MatchEvent,
	MatchState,
	ShotState,
	Team,
} from "./state";
import { type Point, type Rect, type TileGrid, moveBox } from "./tileGrid";

export const STEPS_PER_SECOND = 30;

/** Everything about a map that the rules need. It never changes in a match. */
export type MatchMap = {
	grid: TileGrid;
	/** `spawns` are positions for a Hero, one for each of a team's three. */
	teams: Record<Team, { base: Rect; spawns: readonly Point[] }>;
};

export type MatchSetup = {
	seed: number;
	heroes: readonly {
		id: number;
		team: Team;
		heroClass: HeroClass;
		x: number;
		y: number;
	}[];
};

export type Simulation = {
	start: (setup: MatchSetup) => MatchState;
	/** Moves a match on by one step. It leaves the given state as it was. */
	step: (
		state: MatchState,
		inputs: HeroInputs,
	) => { state: MatchState; events: MatchEvent[] };
};

/** How many steps one attack takes. */
export const attackSteps = (heroClass: HeroClass) =>
	Math.round(balance[heroClass].attackTime * STEPS_PER_SECOND);

const DOWN = Math.PI / 2;

const moveHero = (grid: TileGrid, hero: HeroState, input: HeroInput) => {
	const length = Math.hypot(input.moveX, input.moveY);
	if (length === 0) return { x: hero.x, y: hero.y };
	// Dividing by the length keeps a diagonal as fast as a straight line.
	const distance = balance.hero.speed / STEPS_PER_SECOND / length;
	return moveBox(grid, hero, balance.hero.body, {
		x: input.moveX * distance,
		y: input.moveY * distance,
	});
};

const flyShot = (shot: ShotState): ShotState => {
	const distance = balance.arrow.speed / STEPS_PER_SECOND;
	return {
		...shot,
		x: shot.x + Math.cos(shot.angle) * distance,
		y: shot.y + Math.sin(shot.angle) * distance,
		travelled: shot.travelled + distance,
	};
};

/** The rules of the game, on one map. The same inputs always end the same. */
export const createSimulation = ({
	grid,
}: Pick<MatchMap, "grid">): Simulation => ({
	start: ({ seed, heroes }) => ({
		step: 0,
		random: seed | 0,
		nextShotId: 1,
		heroes: heroes.map(({ id, team, heroClass, x, y }) => ({
			id,
			team,
			heroClass,
			x,
			y,
			moving: false,
			aim: DOWN,
			attack: null,
		})),
		shots: [],
	}),

	step: (state, inputs) => {
		const events: MatchEvent[] = [];
		let { nextShotId } = state;
		const shots = state.shots
			.map(flyShot)
			.filter(({ travelled }) => travelled < balance.arrow.range);

		const heroes = state.heroes.map((hero): HeroState => {
			const input: HeroInput = inputs[hero.id] ?? {
				moveX: 0,
				moveY: 0,
				aim: hero.aim,
				buttons: { attack: false },
			};
			const { x, y } = moveHero(grid, hero, input);

			let attack = hero.attack && {
				...hero.attack,
				elapsed: hero.attack.elapsed + 1,
			};
			if (attack && attack.elapsed >= attackSteps(hero.heroClass)) {
				if (hero.heroClass === "archer") {
					const shotId = nextShotId++;
					shots.push({
						id: shotId,
						heroId: hero.id,
						x: x + Math.cos(attack.aim) * balance.arrow.startDistance,
						y: y + Math.sin(attack.aim) * balance.arrow.startDistance,
						angle: attack.aim,
						travelled: 0,
					});
					events.push({ type: "shot-fired", heroId: hero.id, shotId });
				}
				attack = null;
			}
			if (!attack && input.buttons.attack) {
				attack = { elapsed: 0, aim: input.aim };
				events.push({ type: "attack-started", heroId: hero.id });
			}

			return {
				...hero,
				x,
				y,
				moving: input.moveX !== 0 || input.moveY !== 0,
				aim: input.aim,
				attack,
			};
		});

		return {
			state: { ...state, step: state.step + 1, nextShotId, heroes, shots },
			events,
		};
	},
});
