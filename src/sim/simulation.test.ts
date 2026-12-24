import { describe, expect, it } from "vitest";
import { balance } from "./balance";
import { nextRandom } from "./random";
import {
	type MatchMap,
	type MatchSetup,
	STEPS_PER_SECOND,
	type Simulation,
	createSimulation as createSimulationWithTeams,
	respawnSteps,
} from "./simulation";
import type {
	HeroClass,
	HeroInput,
	HeroInputs,
	MatchEvent,
	MatchState,
} from "./state";
import { type TileGrid, distanceToWall } from "./tileGrid";

const HERO = 0;
const ENEMY = 1;
const ALLY = 2;
const { body } = balance.hero;

/** A map drawn with `#` for walls and `.` for open ground, in 32 px tiles. */
const drawMap = (...rows: string[]): TileGrid => ({
	width: rows[0]?.length ?? 0,
	height: rows.length,
	tileSize: 32,
	solid: [...rows.join("")].map((tile) => tile === "#"),
});

const openField = drawMap(...Array.from({ length: 40 }, () => ".".repeat(40)));

/** Bases in the corners of the open field, away from where the tests fight. */
const teams: MatchMap["teams"] = {
	blue: {
		base: { x: 0, y: 0, width: 200, height: 200 },
		spawns: [
			{ x: 100, y: 40 },
			{ x: 100, y: 80 },
			{ x: 100, y: 120 },
		],
	},
	red: {
		base: { x: 1080, y: 1080, width: 200, height: 200 },
		spawns: [
			{ x: 1180, y: 1100 },
			{ x: 1180, y: 1140 },
			{ x: 1180, y: 1180 },
		],
	},
};
const createSimulation = ({ grid }: { grid: TileGrid }) =>
	createSimulationWithTeams({ grid, teams, lane: [], buildings: null });

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false, q: false, e: false },
	...changes,
});
const attack = (aim = 0) => input({ aim, buttons: { attack: true, q: false, e: false } });

const start = (
	simulation: Simulation,
	{ x, y }: { x: number; y: number },
	heroClass: HeroClass = "knight",
) => simulation.start({ seed: 1, heroes: [{ id: HERO, team: "blue", heroClass, x, y }] });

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

const heroOf = (state: MatchState, heroId = HERO) => {
	const hero = state.heroes.find(({ id }) => id === heroId);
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
			buttons: {
				attack: nextRandom(generator) < 0.2,
				q: nextRandom(generator) < 0.05,
				e: nextRandom(generator) < 0.05,
			},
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

	it("meet a Hero at the feet below and at the middle above", () => {
		// The open tiles of the room go from 32 to 128 px.
		expect(walk(room, inTile(2, 2), { moveY: 1 }).y + 32).toBe(128);
		expect(walk(room, inTile(2, 2), { moveY: -1 }).y).toBe(32);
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

const MIDDLE = { x: 640, y: 640 };

/** A place some way from the middle of the field. */
const away = (angle: number, distance: number) => ({
	x: MIDDLE.x + Math.cos(angle) * distance,
	y: MIDDLE.y + Math.sin(angle) * distance,
});
const degrees = (value: number) => (value * Math.PI) / 180;
const seconds = (value: number) => Math.round(value * STEPS_PER_SECOND);

/** The player's Hero in the middle of the field, with others around it. */
const fight = (
	heroClass: HeroClass,
	others: readonly (Partial<MatchSetup["heroes"][number]> & { x: number; y: number })[],
	grid = openField,
) => {
	const simulation = createSimulation({ grid });
	const state = simulation.start({
		seed: 1,
		heroes: [
			{ id: HERO, heroClass, team: "blue", ...MIDDLE },
			...others.map((other) => ({
				id: ENEMY,
				heroClass: "knight" as const,
				team: "red" as const,
				...other,
			})),
		],
	});
	return {
		state,
		run: (from: MatchState, steps: number, inputs?: HeroInputs) =>
			run(simulation, from, steps, inputs),
	};
};

/** Attacks once with nobody moving, and says who lost how much health. */
const attackOnce = (
	heroClass: HeroClass,
	others: Parameters<typeof fight>[1],
	{ aim = 0, grid = openField } = {},
) => {
	const { state, run } = fight(heroClass, others, grid);
	const clicked = run(state, 1, { [HERO]: attack(aim) });
	const { events } = run(clicked.state, 2 * STEPS_PER_SECOND);
	return events.flatMap((event) =>
		event.type === "hero-hit" ? [[event.heroId, event.damage]] : [],
	);
};

describe("attack timing", () => {
	/** The steps, counted from the click, in which something happened. */
	const stepsOf = (
		heroClass: HeroClass,
		type: MatchEvent["type"],
		inputAt: (step: number) => HeroInput,
		steps: number,
	) => {
		const { state: start, run } = fight(heroClass, [away(0, 60)]);
		let state = start;
		return Array.from({ length: steps }, (_, step) => step).filter((step) => {
			const result = run(state, 1, { [HERO]: inputAt(step) });
			state = result.state;
			return result.events.some((event) => event.type === type);
		});
	};
	const once = (step: number) => (step === 0 ? attack() : input());

	it("hits or shoots once, about 0.25 s after the click", () => {
		for (const [heroClass, type] of [
			["knight", "hero-hit"],
			["archer", "shot-fired"],
			["mage", "shot-fired"],
		] as const) {
			const steps = stepsOf(heroClass, type, once, 60);

			expect(steps).toHaveLength(1);
			expect((steps[0] ?? 0) / STEPS_PER_SECOND).toBeCloseTo(0.25, 1);
		}
	});

	it("repeats at the class's pace while the button is held", () => {
		expect(stepsOf("knight", "hero-hit", () => attack(), 90)).toEqual([
			7,
			7 + seconds(0.8),
			7 + seconds(1.6),
			7 + seconds(2.4),
		]);
		expect(stepsOf("archer", "shot-fired", () => attack(), 90)).toEqual([
			7,
			7 + seconds(1),
			7 + seconds(2),
		]);
		expect(stepsOf("mage", "shot-fired", () => attack(), 90)).toEqual([
			7,
			7 + seconds(1.1),
			7 + seconds(2.2),
		]);
	});

	it("is no faster with many clicks", () => {
		const clicking = (step: number) => (step % 3 === 0 ? attack() : input());

		expect(stepsOf("knight", "attack-started", clicking, 50)).toEqual([
			0, 24, 48,
		]);
	});

	it("aims where the Hero faced at the click", () => {
		const { state, run } = fight("archer", []);
		const clicked = run(state, 1, { [HERO]: attack(0.6) });
		const turned = run(clicked.state, 10, { [HERO]: input({ aim: 3 }) });

		expect(turned.state.shots).toMatchObject([
			{ kind: "arrow", attackerId: HERO, angle: 0.6 },
		]);
	});

	it("slows the Hero down to 60% until the attack is over", () => {
		const { state, run } = fight("archer", []);
		const walking = { moveX: 1 } as const;
		const slow = run(state, STEPS_PER_SECOND, {
			[HERO]: { ...attack(), ...walking },
		});
		expect(heroOf(slow.state).x).toBeCloseTo(MIDDLE.x + 150 * 0.6);

		const after = run(slow.state, STEPS_PER_SECOND, { [HERO]: input(walking) });
		expect(heroOf(after.state).x).toBeCloseTo(MIDDLE.x + 150 * 0.6 + 150);
	});
});

describe("a Knight's swing", () => {
	it("takes 60 health from every enemy in reach", () => {
		expect(
			attackOnce("knight", [
				{ id: 11, ...away(0, 30) },
				{ id: 12, ...away(0.5, 60) },
			]),
		).toEqual([
			[11, 60],
			[12, 60],
		]);
	});

	it("reaches 70 px", () => {
		for (const aim of [0, 1, 2, -2]) {
			expect(attackOnce("knight", [away(aim, 69.9)], { aim })).toHaveLength(1);
			expect(attackOnce("knight", [away(aim, 70.1)], { aim })).toEqual([]);
		}
	});

	it("covers 100° around the aim", () => {
		// The last one aims across the line where angles jump from π to -π.
		for (const aim of [0, 1, Math.PI]) {
			for (const side of [-1, 1]) {
				const at = (angle: number) => [away(aim + side * degrees(angle), 50)];

				expect(attackOnce("knight", at(49), { aim })).toHaveLength(1);
				expect(attackOnce("knight", at(51), { aim })).toEqual([]);
			}
		}
	});

	it("hits an enemy who stands in the same place", () => {
		expect(attackOnce("knight", [MIDDLE])).toHaveLength(1);
	});

	it("does not hurt allies", () => {
		expect(
			attackOnce("knight", [{ id: ALLY, team: "blue", ...away(0, 30) }]),
		).toEqual([]);
	});
});

describe.each([
	{ name: "an Archer's arrow", heroClass: "archer", shot: "arrow", damage: 50, range: 350 },
	{ name: "a Mage's bolt", heroClass: "mage", shot: "bolt", damage: 45, range: 280 },
] as const)("$name", ({ heroClass, shot, damage, range }) => {
	const { speed, startDistance } = balance[shot];

	it(`takes ${damage} health from the first enemy on its way, and no other`, () => {
		expect(
			attackOnce(heroClass, [
				{ id: 12, ...away(0, 250) },
				{ id: 11, ...away(0, 150) },
			]),
		).toEqual([[11, damage]]);
	});

	it("hits enemies closer than where it appears", () => {
		expect(attackOnce(heroClass, [away(0, 20)])).toEqual([[ENEMY, damage]]);
		expect(attackOnce(heroClass, [MIDDLE])).toEqual([[ENEMY, damage]]);
	});

	it("flies straight, in the direction of the aim", () => {
		const { state, run } = fight(heroClass, []);
		const aim = 0.6;
		const clicked = run(state, 1, { [HERO]: attack(aim) });
		const distance = startDistance + speed / 2;
		const flying = run(clicked.state, 7 + seconds(0.5)).state.shots;

		expect(flying).toMatchObject([{ kind: shot, attackerId: HERO, damage }]);
		expect(flying[0]?.x).toBeCloseTo(away(aim, distance).x);
		expect(flying[0]?.y).toBeCloseTo(away(aim, distance).y);
	});

	it(`flies ${range} px`, () => {
		const { left } = balance.hero.target;

		expect(attackOnce(heroClass, [away(0, range - 1 - left)])).toHaveLength(1);
		expect(attackOnce(heroClass, [away(0, range + 1 - left)])).toEqual([]);

		const { state, run } = fight(heroClass, []);
		let now = run(state, 8, { [HERO]: attack() }).state;
		let furthest = 0;
		while (now.shots.length > 0) {
			furthest = now.shots[0]?.x ?? 0;
			now = run(now, 1).state;
		}
		const lastStep = speed / STEPS_PER_SECOND;
		expect(furthest).toBeLessThanOrEqual(MIDDLE.x + range);
		expect(furthest).toBeGreaterThanOrEqual(MIDDLE.x + range - lastStep);
	});

	it("misses an enemy next to its line, or one who steps aside", () => {
		expect(attackOnce(heroClass, [{ x: 800, y: 700 }])).toEqual([]);

		const { state, run } = fight(heroClass, [away(0, range - 50)]);
		const { events } = run(state, STEPS_PER_SECOND, {
			[HERO]: attack(),
			[ENEMY]: input({ moveY: 1 }),
		});
		expect(events.map(({ type }) => type)).not.toContain("hero-hit");
	});

	it("flies through allies and the dead", () => {
		expect(
			attackOnce(heroClass, [
				{ id: ALLY, team: "blue", ...away(0, 100) },
				away(0, 200),
			]),
		).toEqual([[ENEMY, damage]]);

		const { state, run } = fight(heroClass, [away(0, 100), { id: 11, ...away(0, 200) }]);
		const dead = {
			...state,
			heroes: state.heroes.map((hero) =>
				hero.id === ENEMY
					? { ...hero, health: 0, death: { elapsed: 0, duration: 300 } }
					: hero,
			),
		};
		const { events } = run(dead, STEPS_PER_SECOND, { [HERO]: attack() });
		expect(events).toContainEqual({
			type: "hero-hit",
			heroId: 11,
			attackerId: HERO,
			damage,
		});
	});

	it("stops at walls", () => {
		/** The open field with one wall tile, by its column and row. */
		const wallAt = (column: number, row: number) => ({
			...openField,
			solid: openField.solid.map((_, tile) => tile === row * 40 + column),
		});
		const enemy = away(0, 200);
		// The middle of the ground they stand on, half a tile below them.
		const row = Math.floor((MIDDLE.y + 16) / 32);

		expect(attackOnce(heroClass, [enemy], { grid: wallAt(23, row) })).toEqual([]);
		// Behind the enemy, or beside the line, it is not in the way.
		expect(
			attackOnce(heroClass, [enemy], { grid: wallAt(27, row) }),
		).toHaveLength(1);
		expect(
			attackOnce(heroClass, [enemy], { grid: wallAt(23, row - 1) }),
		).toHaveLength(1);
	});
});

describe("death", () => {
	/** A fight where the enemy has only a little health left. */
	const lastHit = (step = 0) => {
		const { state, run } = fight("knight", [
			{ id: 11, x: 900, y: 900 },
			away(0, 50),
		]);
		const weak = {
			...state,
			step,
			heroes: state.heroes.map((hero) =>
				hero.id === ENEMY ? { ...hero, health: 60 } : hero,
			),
		};
		return { ...run(weak, 8, { [HERO]: attack() }), run };
	};

	it("comes when the health runs out", () => {
		const { state, events } = lastHit();

		expect(heroOf(state, ENEMY)).toMatchObject({ health: 0, attack: null });
		expect(heroOf(state, ENEMY).death).not.toBeNull();
		expect(events.slice(-2)).toEqual([
			{ type: "hero-hit", heroId: ENEMY, attackerId: HERO, damage: 60 },
			{ type: "hero-died", heroId: ENEMY, killerId: HERO },
		]);
	});

	it("takes 11 swings, 9 arrows or 9 bolts for a healthy Hero of the same class", () => {
		for (const [attacker, target, hits] of [
			["knight", "knight", 11],
			["archer", "archer", 9],
			["mage", "mage", 9],
		] as const) {
			const { state, run } = fight(attacker, [
				{ heroClass: target, ...away(0, 50) },
			]);
			let [now, taken] = [state, 0];
			while (!heroOf(now, ENEMY).death) {
				const result = run(now, 1, { [HERO]: attack() });
				now = result.state;
				taken += result.events.filter(({ type }) => type === "hero-hit").length;
			}
			expect(taken).toBe(hits);
		}
	});

	it("leaves a Hero unable to act or be hit", () => {
		const { state, run } = lastHit();
		const { x, y } = heroOf(state, ENEMY);
		const { state: later, events } = run(state, 60, {
			[HERO]: attack(),
			[ENEMY]: { ...attack(Math.PI), moveX: 1 },
		});

		expect(heroOf(later, ENEMY)).toMatchObject({ x, y, moving: false, health: 0 });
		expect(new Set(events.map(({ type }) => type))).toEqual(
			new Set(["attack-started"]),
		);
		expect(heroOf(later).health).toBe(balance.knight.health);
	});

	it("can come to both Heroes at once", () => {
		const { state, run } = fight("knight", [away(0, 50)]);
		const weak = {
			...state,
			heroes: state.heroes.map((hero) => ({ ...hero, health: 10 })),
		};
		const { state: after } = run(weak, 8, {
			[HERO]: attack(),
			[ENEMY]: attack(Math.PI),
		});

		expect(after.heroes.every(({ death }) => death !== null)).toBe(true);
	});

	it("lasts from 5 s at the start to 20 s at 12:00, then respawns in base", () => {
		for (const [minute, wait] of [
			[0, 5],
			[6, 12.5],
			[11, 18.75],
		] as const) {
			const { state, run } = lastHit(minute * 60 * STEPS_PER_SECOND);
			const almost = run(state, seconds(wait) - 1);
			expect(heroOf(almost.state, ENEMY).health).toBe(0);

			const { state: back, events } = run(almost.state, 1);
			expect(events).toEqual([{ type: "hero-respawned", heroId: ENEMY }]);
			expect(heroOf(back, ENEMY)).toMatchObject({
				// The second place, for the second Hero of the team.
				...teams.red.spawns[1],
				health: balance.knight.health,
				death: null,
			});
		}
		expect(respawnSteps(seconds(12 * 60))).toBe(seconds(20));
	});
});

describe("healing", () => {
	const healed = (place: { x: number; y: number }, health: number) => {
		const { state, run } = fight("archer", []);
		const hurt = {
			...state,
			heroes: state.heroes.map((hero) => ({ ...hero, ...place, health })),
		};
		return heroOf(run(hurt, STEPS_PER_SECOND).state).health;
	};

	it("gives back a tenth of the maximum health per second in your base", () => {
		expect(healed({ x: 100, y: 100 }, 100)).toBeCloseTo(145);
	});

	it("stops at the maximum", () => {
		expect(healed({ x: 100, y: 100 }, 440)).toBe(450);
	});

	it("does not happen outside, or in the enemy base", () => {
		expect(healed({ x: 220, y: 100 }, 100)).toBe(100);
		expect(healed({ x: 1180, y: 1100 }, 100)).toBe(100);
	});

	it("counts the middle of the ground that the Hero stands on", () => {
		expect(healed({ x: 100, y: 180 }, 100)).toBeGreaterThan(100);
		expect(healed({ x: 100, y: 190 }, 100)).toBe(100);
	});
});

describe("Heroes", () => {
	it("pass through each other", () => {
		const { state, run } = fight("knight", [
			away(0, 60),
			{ id: ALLY, team: "blue", ...away(0, 100) },
		]);
		const { state: after } = run(state, STEPS_PER_SECOND, {
			[HERO]: input({ moveX: 1 }),
		});

		expect(heroOf(after).x).toBeCloseTo(MIDDLE.x + balance.hero.speed);
	});
});

describe("distanceToWall", () => {
	const room = drawMap("#####", "#...#", "#...#", "#...#", "#####");

	it("measures along a line in any direction", () => {
		const from = { x: 80, y: 80 };

		expect(distanceToWall(room, from, 0, 500)).toBeCloseTo(48);
		expect(distanceToWall(room, from, Math.PI, 500)).toBeCloseTo(48);
		expect(distanceToWall(room, from, -Math.PI / 2, 500)).toBeCloseTo(48);
		expect(distanceToWall(room, from, degrees(30), 500)).toBeCloseTo(
			48 / Math.cos(degrees(30)),
		);
	});

	it("is no more than the distance asked about", () => {
		expect(distanceToWall(room, { x: 80, y: 80 }, 0, 20)).toBe(20);
	});

	it("ends at the edge of the map", () => {
		const open = drawMap("...", "...");

		expect(distanceToWall(open, { x: 10, y: 10 }, 0, 500)).toBeCloseTo(86);
	});
});

describe("replays", () => {
	const OTHER = 5;
	const simulation = createSimulation({ grid: openField });
	const setup = {
		seed: 42,
		heroes: [
			{ id: HERO, team: "blue", heroClass: "archer", x: 500, y: 600 },
			{ id: OTHER, team: "red", heroClass: "knight", x: 600, y: 600 },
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
		// They did fight.
		expect(end.heroes.map(({ health }) => health)).not.toEqual([450, 700]);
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
