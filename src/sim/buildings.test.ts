import { describe, expect, it } from "vitest";
import { balance } from "./balance";
import { TOWER_ATTACK_STEPS, isProtected } from "./buildings";
import { minionMaxHealth } from "./minions";
import { MATCH_STEPS, teamScore } from "./result";
import { type MatchSetup, STEPS_PER_SECOND, createSimulation } from "./simulation";
import type {
	BuildingKind,
	BuildingState,
	HeroInput,
	HeroInputs,
	HeroState,
	MatchEvent,
	MatchState,
	MinionState,
	Team,
} from "./state";
import type { Point, TileGrid } from "./tileGrid";

/** An open map of 60×40 tiles, 32 px each, with the lane across the middle. */
const grid: TileGrid = {
	width: 60,
	height: 40,
	tileSize: 32,
	solid: Array.from({ length: 2400 }, () => false),
};
const LANE_Y = 656;
const size = { width: 96, height: 96 };
/** The bases are out of the way, in the lower corners. */
const base = { y: 1200, width: 50, height: 50 };
const map = {
	grid,
	lane: [
		{ x: 192, y: LANE_Y },
		{ x: 1728, y: LANE_Y },
	],
	teams: {
		blue: { base: { x: 0, ...base }, spawns: [{ x: 25, y: 1210 }] },
		red: { base: { x: 1870, ...base }, spawns: [{ x: 1895, y: 1210 }] },
	},
	buildings: {
		blue: {
			tower: { x: 448, y: 448, ...size },
			core: { x: 64, y: 608, ...size },
		},
		red: {
			tower: { x: 1376, y: 448, ...size },
			core: { x: 1760, y: 608, ...size },
		},
	},
};
const simulation = createSimulation(map);

/** The middle of the Red Tower, at the height of positions. */
const TOWER = { x: 1424, y: 480 };
/** A place some way to the left of the Red Tower. */
const near = (distance: number): Point => ({ x: TOWER.x - distance, y: TOWER.y });

const BLUE = 0;
const RED = 1;
const seconds = (value: number) => Math.round(value * STEPS_PER_SECOND);

const hero = (
	id: number,
	team: Team,
	place: Point,
	heroClass: HeroState["heroClass"] = "knight",
): MatchSetup["heroes"][number] => ({ id, team, heroClass, ...place });

const minion = (
	id: number,
	place: Point,
	changes: Partial<MinionState> = {},
): MinionState => ({
	id,
	team: "blue",
	kind: "melee",
	...place,
	moving: false,
	aim: 0,
	laneOffset: 0,
	strength: 1,
	health: minionMaxHealth({ kind: "melee", strength: 1 }),
	cooldown: 0,
	effects: [],
	...changes,
});

type Changes = Partial<MatchState> & {
	/** By team and kind, such as `{ red: { tower: 0 } }`. */
	health?: Partial<Record<Team, Partial<Record<BuildingKind, number>>>>;
};

/** A match just after a wave, so that the next one is far away. */
const match = (
	heroes: MatchSetup["heroes"] = [],
	{ health, ...changes }: Changes = {},
): MatchState => {
	const state = simulation.start({ seed: 1, heroes });
	return {
		...state,
		step: 1,
		nextMinionId: 1000,
		buildings: state.buildings.map((building) => ({
			...building,
			health: health?.[building.team]?.[building.kind] ?? building.health,
		})),
		...changes,
	};
};

const run = (state: MatchState, steps: number, inputs: HeroInputs = {}) => {
	const events: MatchEvent[] = [];
	for (let i = 0; i < steps; i++) {
		const result = simulation.step(state, inputs);
		state = result.state;
		events.push(...result.events);
	}
	return { state, events };
};

const attack = (aim = 0): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim,
	buttons: { attack: true, q: false, e: false },
});

const buildingOf = (state: MatchState, team: Team, kind: BuildingKind) => {
	const found = state.buildings.find(
		(building) => building.team === team && building.kind === kind,
	);
	if (!found) throw new Error(`there is no ${team} ${kind}`);
	return found;
};
const towerTarget = (state: MatchState) => buildingOf(state, "red", "tower").target;
const heroOf = (state: MatchState, id: number) => {
	const found = state.heroes.find((candidate) => candidate.id === id);
	if (!found) throw new Error("the Hero is gone");
	return found;
};

describe("buildings", () => {
	it("stand there with full health, each with an id of its own", () => {
		const state = simulation.start({
			seed: 1,
			heroes: [hero(7, "blue", near(600))],
		});

		expect(
			state.buildings.map(({ team, kind, health }) => [team, kind, health]),
		).toEqual([
			["blue", "tower", balance.tower.health],
			["blue", "core", balance.core.health],
			["red", "tower", balance.tower.health],
			["red", "core", balance.core.health],
		]);
		const { minions } = run(state, 1).state;
		const ids = [...state.heroes, ...state.buildings, ...minions].map(({ id }) => id);
		expect(minions).toHaveLength(2 * (balance.wave.melee + balance.wave.ranged));
		expect(new Set(ids).size).toBe(ids.length);
	});

	it.each([
		["standing", balance.tower.health],
		["fallen", 0],
	])("block the way of Heroes, %s", (_, health) => {
		// Blue's own Tower, so that it doesn't attack.
		const state = match([hero(BLUE, "blue", { x: 400, y: 480 })], {
			health: { blue: { tower: health } },
		});
		const { state: after } = run(state, seconds(1), {
			[BLUE]: { ...attack(), moveX: 1, buttons: { attack: false, q: false, e: false } },
		});

		// The Tower begins at 448 px, and a Hero's body is 16 px to each side.
		expect(heroOf(after, BLUE).x).toBe(448 - 16);
	});

	it("stop the shots of their own team without harm", () => {
		const state = match([hero(BLUE, "blue", { x: 400, y: 480 }, "archer")]);
		const { state: after, events } = run(state, seconds(0.9), { [BLUE]: attack() });

		expect(events.map(({ type }) => type)).toEqual(["attack-started", "shot-fired"]);
		expect(after.shots).toEqual([]);
	});

	it.each([
		["knight", 60, 70],
		["archer", 50, 340],
		["mage", 45, 270],
	] as const)("can be hit by the %s from every side", (heroClass, damage, reach) => {
		// The Red Tower is on 1376–1472 px across and 448–544 px down.
		const away = heroClass === "knight" ? 40 : reach - 60;
		for (const [place, aim] of [
			[{ x: 1376 - away, y: 480 }, 0],
			[{ x: 1472 + away, y: 480 }, Math.PI],
			[{ x: 1424, y: 432 - away }, Math.PI / 2],
			[{ x: 1424, y: 528 + away }, -Math.PI / 2],
		] as const) {
			const state = match([hero(BLUE, "blue", place, heroClass)]);
			const { state: after, events } = run(state, seconds(0.9), {
				[BLUE]: attack(aim),
			});

			expect(events).toContainEqual({
				type: "building-hit",
				buildingId: buildingOf(state, "red", "tower").id,
				attackerId: BLUE,
				damage,
			});
			expect(buildingOf(after, "red", "tower").health).toBe(balance.tower.health - damage);
		}
	});

	it("can be hit by a Knight who aims anywhere at them", () => {
		// Below the left corner, aiming along the front of the Tower's top right.
		const place = { x: 1370, y: 545 };
		const state = match([hero(BLUE, "blue", place)]);
		const aim = Math.atan2(400 - place.y, 1460 - place.x);

		const { state: after } = run(state, 10, { [BLUE]: attack(aim) });
		expect(buildingOf(after, "red", "tower").health).toBe(balance.tower.health - 60);
		const { state: missed } = run(state, 10, { [BLUE]: attack(aim + Math.PI) });
		expect(buildingOf(missed, "red", "tower").health).toBe(balance.tower.health);
	});

	it("are attacked by minions, who come close when melee", () => {
		for (const [kind, damage] of [
			["melee", balance.minion.melee.damage],
			["ranged", balance.minion.ranged.damage],
		] as const) {
			const walking = minion(50, { x: 1200, y: LANE_Y }, { kind, health: 9000 });
			const { state, events } = run(match([], { minions: [walking] }), seconds(6));
			const hits = events.filter(({ type }) => type === "building-hit");

			expect(hits.length).toBeGreaterThan(2);
			expect(hits[0]).toMatchObject({ attackerId: 50, damage });
			const { x = 0, y = 0, moving } = state.minions[0] ?? {};
			expect(moving).toBe(false);
			if (kind === "melee") {
				// How far the minion's feet are from the ground of the Tower.
				const gap = Math.hypot(
					Math.max(1376 - x, 0, x - 1472),
					Math.max(448 - (y + 16), 0, y + 16 - 544),
				);
				expect(gap).toBeGreaterThan(10);
				expect(gap).toBeLessThan(30);
			}
		}
	});

	it("fall when their health runs out, and then stay as they are", () => {
		const state = match([hero(BLUE, "blue", near(88))], {
			health: { red: { tower: 60 } },
		});
		const { id } = buildingOf(state, "red", "tower");
		const { state: after, events } = run(state, seconds(3), { [BLUE]: attack() });

		expect(events).toContainEqual({
			type: "building-destroyed",
			buildingId: id,
			killerId: BLUE,
		});
		expect(events.filter(({ type }) => type === "building-hit")).toHaveLength(1);
		expect(buildingOf(after, "red", "tower")).toMatchObject({
			health: 0,
			target: null,
		});
		// It shot once, before it fell.
		expect(heroOf(after, BLUE).health).toBe(balance.knight.health - balance.tower.damage);
		expect(after.result).toBeNull();
	});
});

describe("a Tower", () => {
	it("takes 50 health a second from an enemy within 400 px", () => {
		const hits = (distance: number) =>
			run(match([hero(BLUE, "blue", near(distance))]), seconds(3)).events.filter(
				({ type }) => type === "hero-hit",
			);

		expect(hits(400)).toHaveLength(3);
		expect(hits(400)[0]).toMatchObject({ heroId: BLUE, damage: 50 });
		expect(hits(401)).toEqual([]);
	});

	it("leaves its own team and the dead alone", () => {
		const state = match([
			hero(RED, "red", near(100)),
			hero(BLUE, "blue", near(200)),
		]);
		const dead = {
			...state,
			heroes: state.heroes.map((one) =>
				one.id === BLUE
					? { ...one, health: 0, death: { elapsed: 0, duration: 900 } }
					: one,
			),
		};
		const { state: after, events } = run(dead, seconds(2));

		expect(events).toEqual([]);
		expect(towerTarget(after)).toBeNull();
	});

	it("attacks the nearest minion before any Hero", () => {
		const state = match([hero(BLUE, "blue", near(80))], {
			minions: [minion(50, near(390)), minion(51, near(330))],
		});
		const { state: after, events } = run(state, 1);

		expect(towerTarget(after)).toEqual({ id: 51, provoked: false });
		expect(events).toMatchObject([
			{ type: "minion-hit", minionId: 51, damage: balance.tower.damage },
		]);
	});

	it("leaves a Hero for a minion that arrives later", () => {
		const { state } = run(match([hero(BLUE, "blue", near(200))]), 5);
		expect(towerTarget(state)?.id).toBe(BLUE);

		const joined = run({ ...state, minions: [minion(50, near(390))] }, 1).state;
		expect(towerTarget(joined)?.id).toBe(50);
	});

	it("keeps its target when another one comes closer", () => {
		const first = run(match([], { minions: [minion(50, near(300))] }), 1).state;
		const both = {
			...first,
			minions: [minion(51, near(200)), ...first.minions],
		};

		expect(towerTarget(run(both, 1).state)?.id).toBe(50);
	});

	it("takes the next target when one dies, without attacking faster", () => {
		const state = match([], {
			minions: [minion(50, near(150), { health: balance.tower.damage }), minion(51, near(300))],
		});
		const { events } = run(state, TOWER_ATTACK_STEPS);
		const hits = events.filter(({ type }) => type === "minion-hit");
		expect(hits).toMatchObject([{ minionId: 50 }]);

		const { events: later } = run(state, TOWER_ATTACK_STEPS + 1);
		expect(later.filter(({ type }) => type === "minion-hit")).toMatchObject([
			{ minionId: 50 },
			{ minionId: 51 },
		]);
	});

	describe("whose Hero is hit", () => {
		/** Blue hits Red once, with a minion of Blue's there too. */
		const provoke = (blueAt: number, redAt: number, heroClass: "knight" | "archer") =>
			run(
				match(
					[
						hero(BLUE, "blue", near(blueAt), heroClass),
						hero(RED, "red", near(redAt)),
					],
					{ minions: [minion(50, near(300), { health: 9000 })] },
				),
				seconds(0.9),
				{ [BLUE]: attack(blueAt > redAt ? 0 : Math.PI) },
			);

		it("turns on the attacker, even with minions there", () => {
			const { state, events } = provoke(200, 150, "knight");
			expect(events).toContainEqual({
				type: "hero-hit",
				heroId: RED,
				attackerId: BLUE,
				damage: 60,
			});
			expect(towerTarget(state)).toEqual({ id: BLUE, provoked: true });

			const { id } = buildingOf(state, "red", "tower");
			expect(run(state, seconds(1)).events).toContainEqual({
				type: "hero-hit",
				heroId: BLUE,
				attackerId: id,
				damage: balance.tower.damage,
			});
		});

		it("lets the attacker go once out of range", () => {
			const { state } = provoke(200, 150, "knight");
			const fled = {
				...state,
				heroes: state.heroes.map((one) =>
					one.id === BLUE ? { ...one, ...near(450) } : one,
				),
			};
			const after = run(fled, 1).state;
			expect(towerTarget(after)).toEqual({ id: 50, provoked: false });

			// Coming back is not enough to be attacked again.
			const back = {
				...after,
				heroes: after.heroes.map((one) =>
					one.id === BLUE ? { ...one, ...near(200) } : one,
				),
			};
			expect(towerTarget(run(back, 1).state)?.id).toBe(50);
		});

		it("does not mind an attacker or a victim out of range", () => {
			for (const [blueAt, redAt] of [
				[600, 380],
				[380, 600],
			] as const) {
				const { state, events } = provoke(blueAt, redAt, "archer");

				expect(events.map(({ type }) => type)).toContain("hero-hit");
				expect(towerTarget(state)?.id).toBe(50);
			}
		});
	});

	it("does not turn on a Hero for hitting a minion or the Tower", () => {
		const state = match([hero(BLUE, "blue", near(88))], {
			minions: [
				minion(50, near(390), { health: 9000 }),
				minion(51, near(62), { team: "red" }),
			],
		});
		const { state: after, events } = run(state, seconds(0.9), { [BLUE]: attack() });

		expect(events.map(({ type }) => type)).toContain("building-hit");
		expect(events).toContainEqual(
			expect.objectContaining({ type: "minion-hit", minionId: 51 }),
		);
		expect(towerTarget(after)?.id).toBe(50);
	});
});

describe("a Core", () => {
	const atCore = { x: 1730, y: 640 };

	it("can't be damaged while its Tower stands", () => {
		const state = match([hero(BLUE, "blue", atCore)], {
			health: { red: { tower: 1 } },
		});
		expect(isProtected(buildingOf(state, "red", "core"), state.buildings)).toBe(true);
		const { state: after, events } = run(state, seconds(2), { [BLUE]: attack() });

		expect(events.map(({ type }) => type)).not.toContain("building-hit");
		expect(buildingOf(after, "red", "core").health).toBe(balance.core.health);
		expect(heroOf(after, BLUE).damage).toBe(0);
	});

	it("can be damaged once its own Tower is gone", () => {
		const damaged = (team: Team) => {
			const state = match([hero(BLUE, "blue", atCore)], {
				health: { [team]: { tower: 0 } },
			});
			const { state: after } = run(state, 10, { [BLUE]: attack() });
			return balance.core.health - buildingOf(after, "red", "core").health;
		};

		expect(damaged("red")).toBe(60);
		expect(damaged("blue")).toBe(0);
	});

	it("is ignored by minions until then", () => {
		const hits = (tower: number) => {
			// Strong enough to survive the Tower.
			const walker = minion(50, { x: 1728, y: LANE_Y }, { health: 9000 });
			const state = match([], { minions: [walker], health: { red: { tower } } });
			const { events } = run(state, seconds(2));
			return events.filter(({ type }) => type === "building-hit").length;
		};

		expect(hits(balance.tower.health)).toBe(0);
		expect(hits(0)).toBeGreaterThan(0);
	});
});

describe("Heroes' scores", () => {
	it("count kills, deaths and the health they really took", () => {
		const state = match(
			[hero(BLUE, "blue", { x: 900, y: 900 }), hero(RED, "red", { x: 940, y: 900 })],
			{ minions: [minion(50, { x: 930, y: 910 }, { team: "red", health: 25 })] },
		);
		const weak = {
			...state,
			heroes: state.heroes.map((one) => (one.id === RED ? { ...one, health: 70 } : one)),
		};
		const { state: after } = run(weak, seconds(1.6), { [BLUE]: attack() });

		// 60 and then the last 10 from the Hero, and 25 from the minion.
		expect(heroOf(after, BLUE)).toMatchObject({ kills: 1, deaths: 0, damage: 95 });
		expect(heroOf(after, RED)).toMatchObject({ kills: 0, deaths: 1, damage: 0 });

		// They last beyond a respawn.
		const { state: later } = run(after, seconds(6));
		expect(heroOf(later, RED)).toMatchObject({ health: balance.knight.health, deaths: 1 });
	});

	it("give nobody a kill when a Tower or minion kills, but the other team a point", () => {
		const state = match([hero(BLUE, "blue", near(200))]);
		const weak = {
			...state,
			heroes: state.heroes.map((one) => ({ ...one, health: 50 })),
		};
		const { state: after } = run(weak, 1);

		expect(heroOf(after, BLUE)).toMatchObject({ deaths: 1, health: 0 });
		expect(after.heroes.every(({ kills }) => kills === 0)).toBe(true);
		expect(teamScore(after.heroes, "red")).toBe(1);
		expect(teamScore(after.heroes, "blue")).toBe(0);
	});
});

describe("the end of a match", () => {
	/** The step after which the time is up. */
	const LAST = MATCH_STEPS - 1;
	const heroes = [
		hero(BLUE, "blue", { x: 900, y: 1000 }),
		hero(RED, "red", { x: 1100, y: 1000 }),
	];
	/** A team scores when a Hero of the other one dies. */
	const withScore = (state: MatchState, blue: number, red: number) => ({
		...state,
		heroes: state.heroes.map((one) => ({
			...one,
			deaths: one.team === "blue" ? red : blue,
		})),
	});
	const resultAt = (state: MatchState) => run(state, 1).state.result;

	it("comes when a Core falls, whoever has more of anything else", () => {
		const state = withScore(
			match([hero(BLUE, "blue", { x: 1730, y: 640 }), ...heroes.slice(1)], {
				health: { red: { tower: 0, core: 50 }, blue: { tower: 1, core: 1 } },
			}),
			0,
			9,
		);
		const { state: after, events } = run(state, 10, { [BLUE]: attack() });

		const result = { end: "core", winner: "blue", decidedBy: "core-health" };
		expect(after.result).toEqual(result);
		expect(events.slice(-2)).toMatchObject([
			{ type: "building-destroyed", killerId: BLUE },
			{ type: "match-ended", result },
		]);
	});

	it("comes at 12:00 and not before", () => {
		expect(MATCH_STEPS / STEPS_PER_SECOND).toBe(12 * 60);
		const state = match(heroes, { step: LAST - 1 });
		const before = run(state, 1).state;
		expect(before.result).toBeNull();

		const { state: after, events } = run(before, 1);
		expect(after.step).toBe(MATCH_STEPS);
		expect(after.result).not.toBeNull();
		expect(events.at(-1)).toMatchObject({ type: "match-ended" });
	});

	it("stops everything", () => {
		const { state } = run(match(heroes, { step: LAST }), 1);

		expect(run(state, 60, { [BLUE]: attack() })).toEqual({ state, events: [] });
	});

	describe("at 12:00", () => {
		/** Every tiebreak favours Red, except for the ones that are changed. */
		const at12 = (
			health: NonNullable<Changes["health"]>,
			blueScore: number,
			redScore: number,
		) =>
			resultAt(
				withScore(match(heroes, { step: LAST, health }), blueScore, redScore),
			);

		it("goes to the healthier Core first", () => {
			const health = {
				blue: { core: 4001, tower: 0 },
				red: { core: 4000, tower: 4000 },
			};

			expect(at12(health, 0, 9)).toEqual({
				end: "time",
				winner: "blue",
				decidedBy: "core-health",
			});
		});

		it("goes to the healthier Tower if the Cores are equal", () => {
			const health = { blue: { tower: 1500 }, red: { tower: 1400 } };

			expect(at12(health, 0, 9)).toEqual({
				end: "time",
				winner: "blue",
				decidedBy: "tower-health",
			});
		});

		it("goes to the team with the higher score if the Towers are equal too", () => {
			expect(at12({}, 3, 2)).toMatchObject({ winner: "blue", decidedBy: "kills" });
			expect(at12({}, 2, 3)).toMatchObject({ winner: "red", decidedBy: "kills" });
		});

		it("is a draw if everything is equal", () => {
			expect(at12({}, 2, 2)).toEqual({
				end: "time",
				winner: null,
				decidedBy: null,
			});
		});

		it("does not take rounding for a lead", () => {
			const health = { blue: { core: 0.1 + 0.2 }, red: { core: 0.3 } };

			expect(at12(health, 0, 1)).toMatchObject({ winner: "red", decidedBy: "kills" });
		});
	});

	describe("with both Cores falling in the same step", () => {
		const bothFall = (blueScore: number, redScore: number) => {
			const state = match(
				[
					hero(BLUE, "blue", { x: 1730, y: 640 }),
					hero(RED, "red", { x: 190, y: 640 }),
				],
				{
					health: { red: { tower: 0, core: 50 }, blue: { tower: 0, core: 50 } },
				},
			);
			const { state: after, events } = run(
				withScore(state, blueScore, redScore),
				10,
				{ [BLUE]: attack(), [RED]: attack(Math.PI) },
			);
			expect(
				events.filter(({ type }) => type === "building-destroyed"),
			).toHaveLength(2);
			return after.result;
		};

		it("goes to the team with the higher score", () => {
			expect(bothFall(1, 2)).toEqual({
				end: "core",
				winner: "red",
				decidedBy: "kills",
			});
			expect(bothFall(2, 1)).toMatchObject({ winner: "blue" });
		});

		it("is a draw if those are equal", () => {
			expect(bothFall(1, 1)).toEqual({
				end: "core",
				winner: null,
				decidedBy: null,
			});
		});
	});
});

it("a match with buildings carries on the same from a state saved as JSON", () => {
	const minions = [minion(50, { x: 1200, y: LANE_Y })];
	const saved = run(match([hero(BLUE, "blue", near(300))], { minions }), 40).state;
	const restored = JSON.parse(JSON.stringify(saved)) as MatchState;

	expect(towerTarget(saved)).not.toBeNull();
	expect(run(restored, 300)).toEqual(run(saved, 300));
});

/** Checks the type too: a Tower that nobody touches is plain data. */
it("a building holds nothing but plain data", () => {
	const [tower] = simulation.start({ seed: 1, heroes: [] }).buildings;

	expect(tower).toEqual({
		id: 1,
		team: "blue",
		kind: "tower",
		ground: map.buildings.blue.tower,
		health: balance.tower.health,
		cooldown: 0,
		target: null,
	} satisfies BuildingState);
});
