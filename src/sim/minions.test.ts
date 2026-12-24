import { describe, expect, it } from "vitest";
import { balance } from "./balance";
import { minionMaxHealth } from "./minions";
import { type MatchSetup, STEPS_PER_SECOND, createSimulation } from "./simulation";
import type {
	HeroInput,
	HeroInputs,
	MatchEvent,
	MatchState,
	MinionState,
	Team,
} from "./state";
import type { Point, TileGrid } from "./tileGrid";

/** A map of 40×40 tiles, 32 px each, with walls where `isWall` says so. */
const field = (
	isWall: (column: number, row: number) => boolean = () => false,
): TileGrid => ({
	width: 40,
	height: 40,
	tileSize: 32,
	solid: Array.from({ length: 1600 }, (_, tile) =>
		isWall(tile % 40, Math.floor(tile / 40)),
	),
});

const LANE_Y = 640;
const lane = [
	{ x: 100, y: LANE_Y },
	{ x: 1180, y: LANE_Y },
];
/** Bases out of the way, in the lower corners. */
const base = { y: 1200, width: 50, height: 50 };
const teams = {
	blue: { base: { x: 0, ...base }, spawns: [{ x: 25, y: 1210 }] },
	red: { base: { x: 1230, ...base }, spawns: [{ x: 1255, y: 1210 }] },
};

const HERO = 0;
const seconds = (value: number) => Math.round(value * STEPS_PER_SECOND);

const setUp = ({
	grid = field(),
	heroes = [],
	minions = [],
	/** Just after a wave, so that the next one is far away. */
	step = 1,
}: {
	grid?: TileGrid;
	heroes?: MatchSetup["heroes"];
	minions?: MinionState[];
	step?: number;
} = {}) => {
	const simulation = createSimulation({ grid, teams, lane, buildings: null });
	const state: MatchState = {
		...simulation.start({ seed: 1, heroes }),
		minions,
		nextMinionId: 1000,
		step,
	};
	return {
		state,
		run: (from: MatchState, steps: number, inputs: HeroInputs = {}) => {
			let state = from;
			const events: MatchEvent[] = [];
			for (let i = 0; i < steps; i++) {
				const result = simulation.step(state, inputs);
				state = result.state;
				events.push(...result.events);
			}
			return { state, events };
		},
	};
};

const minion = (changes: Partial<MinionState> & { id: number }): MinionState => {
	const kind = changes.kind ?? "melee";
	const strength = changes.strength ?? 1;
	return {
		team: "blue",
		x: 640,
		y: LANE_Y,
		moving: false,
		aim: 0,
		laneOffset: 0,
		health: minionMaxHealth({ kind, strength }),
		cooldown: 0,
		effects: [],
		...changes,
		kind,
		strength,
	};
};
const hero = (
	place: Point,
	changes: Partial<MatchSetup["heroes"][number]> = {},
): MatchSetup["heroes"][number] => ({
	id: HERO,
	team: "red",
	heroClass: "knight",
	...place,
	...changes,
});
const attack = (aim = 0): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim,
	buttons: { attack: true, q: false, e: false },
});

const minionOf = (state: MatchState, id: number) => {
	const found = state.minions.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`minion ${id} is gone`);
	return found;
};
const idsOf = (state: MatchState, team: Team) =>
	state.minions.filter((one) => one.team === team).map(({ id }) => id);

/** Everyone hit, by whom and how hard. */
const hitsIn = (events: readonly MatchEvent[]) =>
	events.flatMap((event) => {
		if (event.type === "hero-hit") {
			return [[event.heroId, event.attackerId, event.damage]];
		}
		if (event.type === "minion-hit") {
			return [[event.minionId, event.attackerId, event.damage]];
		}
		return [];
	});

describe("waves", () => {
	it("bring five melee minions and a ranged one to each team at the start", () => {
		const { state, run } = setUp({ step: 0 });
		const { minions } = run(state, 1).state;

		for (const team of ["blue", "red"] as const) {
			const kinds = minions.filter((one) => one.team === team).map(({ kind }) => kind);
			expect(kinds).toEqual([...Array<string>(5).fill("melee"), "ranged"]);
		}
	});

	it("come every 35 s", () => {
		const { state, run } = setUp({ step: 0 });
		const arrivals: number[] = [];
		let now = state;
		while (now.step < seconds(110)) {
			const before = now.nextMinionId;
			now = run(now, 1).state;
			if (now.nextMinionId > before) arrivals.push(now.step);
		}

		expect(arrivals).toEqual([1, 1051, 2101, 3151]);
	});

	it("start at their own Core, side by side", () => {
		const { state, run } = setUp({ step: 0 });
		const { minions } = run(state, 1).state;

		for (const { team, x, y } of minions) {
			expect(Math.abs(x - (team === "blue" ? 100 : 1180))).toBeLessThan(50);
			expect(Math.abs(y - LANE_Y)).toBeLessThan(balance.minion.laneWidth);
		}
		const ys = minions.slice(0, 5).map(({ y }) => y);
		for (const [index, y] of ys.slice(1).entries()) {
			expect(y - (ys[index] ?? 0)).toBeGreaterThan(15);
		}
	});

	it("never bring a team above 20, and fill it up to that", () => {
		// Far from the other team, so nobody dies.
		const waiting = (count: number) =>
			Array.from({ length: count }, (_, id) => minion({ id: id + 1, x: 1180 }));
		const alive = (count: number) => {
			const { state, run } = setUp({ step: seconds(35), minions: waiting(count) });
			return idsOf(run(state, 1).state, "blue").length;
		};

		expect(alive(16)).toBe(20);
		expect(alive(18)).toBe(20);
		expect(alive(20)).toBe(20);

		// The limit is each team's own.
		const { state, run } = setUp({ step: seconds(35), minions: waiting(20) });
		expect(idsOf(run(state, 1).state, "red")).toHaveLength(6);
	});

	it("give every minion an id of its own, apart from the Heroes'", () => {
		const simulation = createSimulation({
			grid: field(),
			teams,
			lane,
			buildings: null,
		});
		let state = simulation.start({
			seed: 1,
			heroes: [hero({ x: 25, y: 1210 }, { id: 103 })],
		});
		const seen = new Map<number, string>();
		while (state.step < seconds(80)) {
			state = simulation.step(state, {}).state;
			for (const { id, team, kind } of state.minions) {
				expect(id).toBeGreaterThan(103);
				const known = seen.get(id) ?? `${team} ${kind}`;
				expect(`${team} ${kind}`).toBe(known);
				seen.set(id, known);
			}
		}
		// Three waves for each team.
		expect(seen.size).toBe(3 * 2 * 6);
	});

	it("are 20% stronger every 3 minutes", () => {
		/** The health and damage of the wave that comes at some time. */
		const waveAt = (time: number) => {
			const { state, run } = setUp({ step: seconds(time) });
			const wave = run(state, 1).state.minions;
			const melee = wave.find(({ kind }) => kind === "melee");
			const ranged = wave.find(({ kind }) => kind === "ranged");
			if (!melee || !ranged) throw new Error("no wave came");
			// Each hits a Hero right in front of it, in its first moment.
			const damage = [melee, ranged].map((one) => {
				const fight = setUp({
					heroes: [hero({ x: 660, y: LANE_Y })],
					minions: [{ ...one, x: 640, y: LANE_Y }],
				});
				return hitsIn(fight.run(fight.state, 1).events)[0]?.[2];
			});
			return [melee.health, ranged.health, ...damage];
		};
		const times = (factor: number) =>
			[250, 150, 25, 20].map((value) => expect.closeTo(value * factor));

		expect(waveAt(0)).toEqual(times(1));
		expect(waveAt(175)).toEqual(times(1));
		expect(waveAt(210)).toEqual(times(1.2));
		expect(waveAt(350)).toEqual(times(1.2));
		expect(waveAt(385)).toEqual(times(1.2 ** 2));
		expect(waveAt(700)).toEqual(times(1.2 ** 3));
	});

	it("do not strengthen the minions who are already there", () => {
		const { state, run } = setUp({
			step: seconds(179),
			minions: [minion({ id: 1, x: 1180 })],
		});

		expect(minionOf(run(state, seconds(2)).state, 1)).toMatchObject({
			strength: 1,
			health: 250,
		});
	});

	it("do not come to a map without a lane", () => {
		const simulation = createSimulation({
			grid: field(),
			teams,
			lane: [],
			buildings: null,
		});
		const { state } = simulation.step(simulation.start({ seed: 1, heroes: [] }), {});

		expect(state.minions).toEqual([]);
	});
});

describe("a minion on its way", () => {
	it("walks along the lane at 120 px/s, towards the enemy Core", () => {
		const { state, run } = setUp({
			minions: [minion({ id: 1 }), minion({ id: 2, team: "red", y: 1000 })],
		});
		// The red one starts off the lane and out of sight.
		const after = run(state, STEPS_PER_SECOND).state;

		expect(minionOf(after, 1).x).toBeCloseTo(640 + 120);
		expect(minionOf(after, 1)).toMatchObject({ moving: true });
		expect(minionOf(after, 2).y).toBeCloseTo(1000 - 120);
		const later = run(after, seconds(5)).state;
		expect(minionOf(later, 2).x).toBeLessThan(640);
	});

	it("keeps its place beside the line", () => {
		const { state, run } = setUp({
			minions: [minion({ id: 1, laneOffset: 40 })],
		});
		const after = run(state, seconds(5)).state;

		expect(minionOf(after, 1).y).toBeCloseTo(LANE_Y + 40, 0);
	});

	it("stops at the end of the lane", () => {
		const { state, run } = setUp({ minions: [minion({ id: 1, x: 1150 })] });
		const after = run(state, seconds(3)).state;

		expect(minionOf(after, 1)).toMatchObject({
			x: expect.closeTo(1180, 0),
			moving: false,
		});
	});

	it("gets back to the lane round walls", () => {
		// A pocket that opens away from the lane.
		const grid = field(
			(column, row) =>
				(row === 26 && column >= 15 && column <= 25) ||
				((column === 15 || column === 25) && row >= 26 && row <= 32),
		);
		const { state, run } = setUp({
			grid,
			minions: [minion({ id: 1, x: 656, y: 880 })],
		});
		const after = run(state, seconds(20)).state;

		expect(Math.abs(minionOf(after, 1).y - LANE_Y)).toBeLessThan(5);
	});
});

describe("a minion's target", () => {
	/** Who a blue minion in the middle hits first, if anyone. */
	const firstHit = (
		changes: Partial<MinionState>,
		others: { heroes?: MatchSetup["heroes"]; minions?: MinionState[] },
		{ grid = field(), time = 2 } = {},
	) => {
		const { state, run } = setUp({
			grid,
			heroes: others.heroes ?? [],
			minions: [minion({ id: 1, ...changes }), ...(others.minions ?? [])],
		});
		return hitsIn(run(state, seconds(time)).events).find(
			([, attackerId]) => attackerId === 1,
		)?.[0];
	};
	const enemy = (id: number, x: number, y = LANE_Y) =>
		minion({ id, x, y, team: "red" });

	it("is the nearest enemy, Hero or minion, whatever their order", () => {
		const near = hero({ x: 660, y: LANE_Y });
		expect(firstHit({}, { heroes: [near], minions: [enemy(2, 670)] })).toBe(HERO);
		expect(firstHit({}, { heroes: [near], minions: [enemy(2, 650)] })).toBe(2);
		expect(firstHit({}, { minions: [enemy(2, 680), enemy(3, 610)] })).toBe(3);
		expect(firstHit({}, { minions: [enemy(3, 610), enemy(2, 680)] })).toBe(3);
	});

	it("is not an ally or a dead Hero", () => {
		const ally = hero({ x: 650, y: LANE_Y }, { team: "blue" });
		expect(firstHit({}, { heroes: [ally], minions: [enemy(2, 670)] })).toBe(2);

		const { state, run } = setUp({
			heroes: [hero({ x: 650, y: LANE_Y })],
			minions: [minion({ id: 1 })],
		});
		const dead = {
			...state,
			heroes: state.heroes.map((one) => ({
				...one,
				health: 0,
				death: { elapsed: 0, duration: 900 },
			})),
		};
		expect(hitsIn(run(dead, seconds(2)).events)).toEqual([]);
	});

	it("is out of reach behind a wall", () => {
		const grid = field((column) => column === 22);
		const behind = hero({ x: 800, y: LANE_Y });

		expect(firstHit({ kind: "ranged" }, { heroes: [behind] })).toBe(HERO);
		expect(firstHit({ kind: "ranged" }, { heroes: [behind] }, { grid })).toBe(
			undefined,
		);
	});

	it("is chased, then attacked", () => {
		const waiting = { heroes: [hero({ x: 700, y: LANE_Y + 150 })] };

		expect(firstHit({}, waiting, { time: 4 })).toBe(HERO);
	});

	it("is not chased far from the lane, only shot at", () => {
		const { leash } = balance.minion;
		const far = { heroes: [hero({ x: 640, y: LANE_Y + leash + 20 })] };

		expect(firstHit({}, far, { time: 10 })).toBe(undefined);
		expect(firstHit({ kind: "ranged" }, far)).toBe(HERO);
	});

	it("lets the minion return to the lane once it is gone", () => {
		const { state, run } = setUp({
			heroes: [hero({ x: 640, y: LANE_Y + 180 })],
			minions: [minion({ id: 1 })],
		});
		const chasing = run(state, seconds(2)).state;
		expect(minionOf(chasing, 1).y).toBeGreaterThan(LANE_Y + 130);

		const gone = { ...chasing, heroes: [] };
		const after = minionOf(run(gone, seconds(5)).state, 1);
		expect(Math.abs(after.y - LANE_Y)).toBeLessThan(5);
		expect(after.x).toBeGreaterThan(700);
	});
});

describe("a minion's attack", () => {
	it("takes 25 health a second when melee, and 20 every 1.2 s when ranged", () => {
		for (const [kind, damage, time] of [
			["melee", 25, 1],
			["ranged", 20, 1.2],
		] as const) {
			const { state, run } = setUp({
				heroes: [hero({ x: 660, y: LANE_Y })],
				minions: [minion({ id: 1, kind })],
			});
			const hits = hitsIn(run(state, seconds(time * 5)).events);

			expect(hits).toEqual(Array.from({ length: 5 }, () => [HERO, 1, damage]));
		}
	});

	it("reaches 250 px when ranged, and lets the target step aside", () => {
		const { state, run } = setUp({
			heroes: [hero({ x: 640 + 249, y: LANE_Y })],
			minions: [minion({ id: 1, kind: "ranged" })],
		});
		const shot = run(state, 1);
		expect(shot.state.shots).toMatchObject([
			{ kind: "orb", attackerId: 1, team: "blue", damage: 20 },
		]);
		expect(minionOf(shot.state, 1).x).toBe(640);
		expect(hitsIn(run(shot.state, seconds(1)).events)).toEqual([[HERO, 1, 20]]);

		const down: HeroInput = { ...attack(), moveY: 1, buttons: { attack: false, q: false, e: false } };
		const dodged = run(shot.state, seconds(1), { [HERO]: down });
		expect(hitsIn(dodged.events)).toEqual([]);
	});

	it("can kill a Hero, who then counts as killed by the minion", () => {
		const { state, run } = setUp({
			heroes: [hero({ x: 660, y: LANE_Y })],
			minions: [minion({ id: 1 })],
		});
		const weak = {
			...state,
			heroes: state.heroes.map((one) => ({ ...one, health: 10 })),
		};

		expect(run(weak, 1).events).toContainEqual({
			type: "hero-died",
			heroId: HERO,
			killerId: 1,
		});
	});
});

describe("Heroes against minions", () => {
	it("hit several at once with a Knight's swing", () => {
		const { state, run } = setUp({
			heroes: [hero({ x: 600, y: LANE_Y }, { team: "blue" })],
			minions: [
				minion({ id: 1, team: "red", x: 640 }),
				minion({ id: 2, team: "red", x: 640, y: LANE_Y + 25 }),
				minion({ id: 3, team: "red", x: 640, y: LANE_Y - 25 }),
				minion({ id: 4, team: "blue", x: 640 }),
			],
		});
		const { events } = run(state, 8, { [HERO]: attack() });
		const swing = hitsIn(events).filter(([, attackerId]) => attackerId === HERO);

		expect(swing).toEqual([
			[1, HERO, 60],
			[2, HERO, 60],
			[3, HERO, 60],
		]);
	});

	it.each([
		["archer", "an arrow", 50],
		["mage", "a magic bolt", 45],
	] as const)("hit the first one as the %s, with %s", (heroClass, _, damage) => {
		const { state, run } = setUp({
			heroes: [hero({ x: 400, y: LANE_Y }, { team: "blue", heroClass })],
			minions: [
				minion({ id: 1, team: "red", x: 640 }),
				minion({ id: 2, team: "red", x: 600 }),
			],
		});
		const clicked = run(state, 1, { [HERO]: attack() });
		const { events } = run(clicked.state, seconds(1));
		const byHero = hitsIn(events).filter(([, attackerId]) => attackerId === HERO);

		expect(byHero).toEqual([[2, HERO, damage]]);
	});

	it("kill them for good", () => {
		const { state, run } = setUp({
			heroes: [hero({ x: 600, y: LANE_Y }, { team: "blue" })],
			minions: [minion({ id: 1, team: "red", x: 640, health: 60 })],
		});
		const { state: after, events } = run(state, 8, { [HERO]: attack() });

		expect(after.minions).toEqual([]);
		expect(events.slice(-2)).toEqual([
			{ type: "minion-hit", minionId: 1, attackerId: HERO, damage: 60 },
			{ type: "minion-died", minionId: 1, killerId: HERO },
		]);
	});
});

describe("a match with minions", () => {
	it("gives neither team an advantage", () => {
		const { state, run } = setUp({ step: 0 });
		let now = state;
		let killed = 0;
		for (let second = 0; second < 180; second++) {
			const result = run(now, STEPS_PER_SECOND);
			now = result.state;
			killed += result.events.filter(({ type }) => type === "minion-died").length;
			const side = (team: Team) =>
				now.minions
					.filter((one) => one.team === team)
					.map(({ x, y, health }) => [
						expect.closeTo(team === "blue" ? x : 1280 - x, 3),
						expect.closeTo(y, 3),
						expect.closeTo(health, 3),
					]);
			const plain = now.minions
				.filter(({ team }) => team === "red")
				.map(({ x, y, health }) => [1280 - x, y, health]);
			expect(plain).toEqual(side("blue"));
		}
		expect(killed).toBeGreaterThan(20);
	});

	it("carries on the same from a state saved as JSON", () => {
		const { state, run } = setUp({
			step: 0,
			heroes: [hero({ x: 640, y: LANE_Y })],
		});
		const saved = run(state, seconds(40)).state;
		const restored = JSON.parse(JSON.stringify(saved)) as MatchState;

		expect(saved.minions.length).toBeGreaterThan(0);
		expect(run(restored, seconds(40))).toEqual(run(saved, seconds(40)));
	});
});
