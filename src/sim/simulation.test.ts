import { describe, expect, it } from "vitest";
import { balance } from "./balance";
import { nextRandom } from "./random";
import {
	STEPS_PER_SECOND,
	type Simulation,
	attackSteps,
	createSimulation,
} from "./simulation";
import type {
	HeroClass,
	HeroInput,
	HeroInputs,
	MatchEvent,
	MatchState,
} from "./state";
import type { TileGrid } from "./tileGrid";
import { gridFromTiled } from "./tiledMap";

const HERO = 0;
const { body } = balance.hero;

/** A map drawn with `#` for walls and `.` for open ground, in 32 px tiles. */
const drawMap = (...rows: string[]): TileGrid => ({
	width: rows[0]?.length ?? 0,
	height: rows.length,
	tileSize: 32,
	solid: [...rows.join("")].map((tile) => tile === "#"),
});

const openField = drawMap(...Array.from({ length: 40 }, () => ".".repeat(40)));

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false },
	...changes,
});
const attack = (aim = 0) => input({ aim, buttons: { attack: true } });

const start = (
	simulation: Simulation,
	{ x, y }: { x: number; y: number },
	heroClass: HeroClass = "knight",
) => simulation.start({ seed: 1, heroes: [{ id: HERO, heroClass, x, y }] });

/** Plays the same inputs for some steps and collects everything that happens. */
const run = (
	simulation: Simulation,
	state: MatchState,
	steps: number,
	inputs: HeroInputs = {},
) => {
	const events: MatchEvent[] = [];
	for (let i = 0; i < steps; i++) {
		const result = simulation.step(state, inputs);
		state = result.state;
		events.push(...result.events);
	}
	return { state, events };
};

const heroOf = (state: MatchState) => {
	const hero = state.heroes.find(({ id }) => id === HERO);
	if (!hero) throw new Error("the Hero is gone");
	return hero;
};

/** Puts a Hero down, holds a direction for some steps and says where it ends. */
const walk = (
	grid: TileGrid,
	from: { x: number; y: number },
	move: Partial<HeroInput>,
	steps: number = STEPS_PER_SECOND,
) => {
	const simulation = createSimulation({ grid });
	const { x, y } = heroOf(
		run(simulation, start(simulation, from), steps, { [HERO]: input(move) })
			.state,
	);
	return { x, y };
};

/** Where a Hero stands when its body fills the tile. */
const inTile = (column: number, row: number) => ({
	x: column * 32 - body.left,
	y: row * 32 - body.top,
});

const deepFreeze = <T>(value: T): T => {
	if (typeof value === "object" && value !== null) {
		Object.values(value).forEach(deepFreeze);
		Object.freeze(value);
	}
	return value;
};

/** The same erratic inputs for a seed: walking, aiming and attacking. */
const erraticInputs = (seed: number, steps: number): HeroInput[] => {
	const generator = { random: seed };
	const direction = () => (Math.floor(nextRandom(generator) * 3) - 1) as -1 | 0 | 1;
	let current = input();
	return Array.from({ length: steps }, () => {
		if (nextRandom(generator) < 0.1) {
			current = input({ moveX: direction(), moveY: direction() });
		}
		return {
			...current,
			aim: (nextRandom(generator) * 2 - 1) * Math.PI,
			buttons: { attack: nextRandom(generator) < 0.2 },
		};
	});
};

describe("walking", () => {
	const middle = { x: 640, y: 640 };

	it("covers the balance file's speed in one second", () => {
		expect(walk(openField, middle, { moveX: 1 })).toEqual({
			x: 640 + balance.hero.speed,
			y: 640,
		});
		expect(walk(openField, middle, { moveY: -1 })).toEqual({
			x: 640,
			y: 640 - balance.hero.speed,
		});
	});

	it("is as fast diagonally as in a straight line", () => {
		for (const moveX of [-1, 1] as const) {
			for (const moveY of [-1, 1] as const) {
				const end = walk(openField, middle, { moveX, moveY });
				const [dx, dy] = [end.x - middle.x, end.y - middle.y];

				expect(Math.hypot(dx, dy)).toBeCloseTo(balance.hero.speed);
				expect(dx).toBeCloseTo(moveX * Math.abs(dy));
				expect(Math.sign(dy)).toBe(moveY);
			}
		}
	});

	it("stands still without an input", () => {
		const simulation = createSimulation({ grid: openField });
		const { state } = run(simulation, start(simulation, middle), 10);

		expect(heroOf(state)).toMatchObject({ ...middle, moving: false });
	});
});

describe("walls", () => {
	const room = drawMap("#####", "#...#", "#...#", "#...#", "#####");

	it("stop a Hero from every side", () => {
		const centre = inTile(2, 2);

		expect(walk(room, centre, { moveX: -1 })).toEqual(inTile(1, 2));
		expect(walk(room, centre, { moveX: 1 })).toEqual(inTile(3, 2));
		expect(walk(room, centre, { moveY: -1 })).toEqual(inTile(2, 1));
		expect(walk(room, centre, { moveY: 1 })).toEqual(inTile(2, 3));
	});

	it("let a Hero slide along them", () => {
		const alongWall = walk(room, inTile(3, 1), { moveX: 1, moveY: 1 }, 6);

		expect(alongWall.x).toBe(inTile(3, 1).x);
		expect(alongWall.y).toBeCloseTo(
			inTile(3, 1).y + (balance.hero.speed * 6) / STEPS_PER_SECOND / Math.SQRT2,
		);
	});

	it("leave a gap of one tile open", () => {
		const gap = drawMap(".....", "##.##", ".....");

		expect(walk(gap, inTile(2, 0), { moveY: 1 })).toEqual(inTile(2, 2));
	});

	it("hold against erratic walking", () => {
		const maze = drawMap(
			"........",
			".##.#.#.",
			".#..#...",
			"...##.#.",
			".#....#.",
			".##.#...",
			"......#.",
		);
		const simulation = createSimulation({ grid: maze });
		let state = start(simulation, inTile(0, 0));
		const visited = new Set<string>();

		for (const next of erraticInputs(7, 6000)) {
			state = simulation.step(state, { [HERO]: next }).state;
			const { x, y } = heroOf(state);
			// Just inside each corner of the body, to leave room for rounding.
			for (const cornerX of [x + body.left + 0.01, x + body.right - 0.01]) {
				for (const cornerY of [y + body.top + 0.01, y + body.bottom - 0.01]) {
					const [column, row] = [
						Math.floor(cornerX / 32),
						Math.floor(cornerY / 32),
					];
					expect(maze.solid[row * maze.width + column]).toBe(false);
					visited.add(`${column},${row}`);
				}
			}
		}
		// It got around, rather than getting stuck in a corner.
		expect(visited.size).toBeGreaterThan(15);
	});
});

describe("map edges", () => {
	it("stop a Hero like walls", () => {
		const small = drawMap("...", "...", "...");
		const centre = inTile(1, 1);

		expect(walk(small, centre, { moveX: -1, moveY: -1 })).toEqual(inTile(0, 0));
		expect(walk(small, centre, { moveX: 1, moveY: 1 })).toEqual(inTile(2, 2));
	});
});

describe("attacks", () => {
	const middle = { x: 640, y: 640 };

	it("send an Archer's arrow where they aimed, once the shot is drawn", () => {
		const simulation = createSimulation({ grid: openField });
		const aim = 0.6;
		const steps = attackSteps("archer");
		const drawn = run(simulation, start(simulation, middle, "archer"), 1, {
			[HERO]: attack(aim),
		});
		expect(drawn.events).toEqual([{ type: "attack-started", heroId: HERO }]);

		// Turning away afterwards does not move the shot.
		const turned = { [HERO]: input({ aim: 3 }) };
		const waiting = run(simulation, drawn.state, steps - 1, turned);
		expect(waiting.state.shots).toEqual([]);

		const fired = run(simulation, waiting.state, 1, turned);
		expect(fired.events).toEqual([
			{ type: "shot-fired", heroId: HERO, shotId: 1 },
		]);
		expect(heroOf(fired.state).attack).toBeNull();

		const flying = run(simulation, fired.state, STEPS_PER_SECOND).state.shots[0];
		const distance = balance.arrow.startDistance + balance.arrow.speed;
		expect(flying?.x).toBeCloseTo(middle.x + Math.cos(aim) * distance);
		expect(flying?.y).toBeCloseTo(middle.y + Math.sin(aim) * distance);
	});

	it("ignore the button until the last one is over", () => {
		const simulation = createSimulation({ grid: openField });
		const steps = attackSteps("archer");
		const { events } = run(
			simulation,
			start(simulation, middle, "archer"),
			steps + 1,
			{ [HERO]: attack() },
		);

		expect(events.map(({ type }) => type)).toEqual([
			"attack-started",
			"shot-fired",
			"attack-started",
		]);
	});

	it("end an arrow at its range", () => {
		const simulation = createSimulation({ grid: openField });
		const { state } = run(simulation, start(simulation, middle, "archer"), 1, {
			[HERO]: attack(),
		});
		const flight = Math.ceil(
			(balance.arrow.range / balance.arrow.speed) * STEPS_PER_SECOND,
		);
		const almost = run(simulation, state, attackSteps("archer") + flight - 1);

		expect(almost.state.shots).toHaveLength(1);
		expect(run(simulation, almost.state, 1).state.shots).toEqual([]);
	});

	it("of a Knight send nothing flying", () => {
		const simulation = createSimulation({ grid: openField });
		const swing = run(simulation, start(simulation, middle), 1, {
			[HERO]: attack(),
		});
		expect(heroOf(swing.state).attack).not.toBeNull();

		const after = run(simulation, swing.state, attackSteps("knight"));
		expect(heroOf(after.state).attack).toBeNull();
		expect(after.state.shots).toEqual([]);
	});
});

describe("replays", () => {
	const OTHER = 5;
	const simulation = createSimulation({ grid: openField });
	const setup = {
		seed: 42,
		heroes: [
			{ id: HERO, heroClass: "archer", x: 200, y: 200 },
			{ id: OTHER, heroClass: "knight", x: 600, y: 600 },
		],
	} as const;
	const first = erraticInputs(1, 600);
	const second = erraticInputs(2, 600);
	const play = (state: MatchState, from: number, to: number) => {
		for (let i = from; i < to; i++) {
			state = simulation.step(state, {
				[HERO]: first[i],
				[OTHER]: second[i],
			}).state;
		}
		return state;
	};

	it("end the same with the same seed and inputs", () => {
		const end = play(simulation.start(setup), 0, 600);

		expect(play(simulation.start(setup), 0, 600)).toEqual(end);
		expect(end.nextShotId).toBeGreaterThan(5);
	});

	it("carry on from a state saved as JSON", () => {
		// Stops while an attack and an arrow are under way.
		let state = simulation.start(setup);
		let step = 0;
		while (!(state.heroes[0]?.attack && state.shots.length > 0)) {
			state = play(state, step, ++step);
		}
		const restored = JSON.parse(JSON.stringify(state)) as MatchState;

		expect(restored).toEqual(state);
		expect(play(restored, step, 600)).toEqual(play(state, step, 600));
	});

	it("leave the state they were given as it was", () => {
		const state = deepFreeze(play(simulation.start(setup), 0, 100));

		expect(() => play(state, 100, 200)).not.toThrow();
	});
});

describe("nextRandom", () => {
	const draw = (generator: { random: number }) =>
		Array.from({ length: 1000 }, () => nextRandom(generator));

	it("repeats for a seed and differs between seeds", () => {
		expect(draw({ random: 3 })).toEqual(draw({ random: 3 }));
		expect(draw({ random: 3 })).not.toEqual(draw({ random: 4 }));
	});

	it("spreads evenly from 0 to 1", () => {
		const numbers = draw({ random: 3 });

		expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...numbers)).toBeLessThan(1);
		const mean = numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
		expect(mean).toBeGreaterThan(0.45);
		expect(mean).toBeLessThan(0.55);
	});
});

describe("gridFromTiled", () => {
	it("makes walls of the water and trees, but not the floor", () => {
		const grid = gridFromTiled({
			width: 2,
			height: 2,
			tilewidth: 32,
			layers: [
				{ name: "Floor", data: [5, 5, 5, 5] },
				{ name: "Water", data: [0, 7, 0, 0] },
				{ name: "Trees", data: [0, 0, 9, 0] },
			],
		});

		expect(grid).toEqual(drawMap(".#", "#."));
	});
});
