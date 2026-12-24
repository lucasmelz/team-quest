import { describe, expect, it } from "vitest";
import { balance } from "./balance";
import { buyProblem, maxHealth, nextPrice } from "./gear";
import { minionMaxHealth } from "./minions";
import {
	type MatchMap,
	type MatchSetup,
	STEPS_PER_SECOND,
	createSimulation,
} from "./simulation";
import type {
	AbilityKey,
	Gear,
	GearSlot,
	HeroClass,
	HeroInput,
	HeroInputs,
	HeroState,
	MatchEvent,
	MatchState,
	MinionState,
	Team,
	Tier,
} from "./state";
import type { Point } from "./tileGrid";

const HERO = 0;
const ENEMY = 1;
const ALLY = 2;
const OTHER = 3;
const MIDDLE = { x: 960, y: 640 };
const right = (distance: number): Point => ({
	x: MIDDLE.x + distance,
	y: MIDDLE.y,
});

/** An open field with a base at either end, and buildings but no waves. */
const map: MatchMap = {
	grid: {
		width: 60,
		height: 40,
		tileSize: 32,
		solid: Array.from({ length: 2400 }, () => false),
	},
	teams: {
		blue: {
			base: { x: 0, y: 0, width: 200, height: 200 },
			spawns: [{ x: 100, y: 100 }],
		},
		red: {
			base: { x: 1720, y: 1080, width: 200, height: 200 },
			spawns: [{ x: 1820, y: 1140 }],
		},
	},
	lane: [],
	buildings: {
		blue: {
			tower: { x: 32, y: 1184, width: 64, height: 64 },
			core: { x: 32, y: 1088, width: 64, height: 64 },
		},
		red: {
			tower: { x: 1824, y: 32, width: 64, height: 64 },
			core: { x: 1824, y: 128, width: 64, height: 64 },
		},
	},
};
const simulation = createSimulation(map);
/** The same with minions. Its first wave comes in step 1. */
const withLane = createSimulation({
	...map,
	lane: [
		{ x: 200, y: 640 },
		{ x: 1720, y: 640 },
	],
});
const IN_BASE = { x: 100, y: 100 };

const seconds = (value: number) => Math.round(value * STEPS_PER_SECOND);

type Placed = Point &
	Partial<HeroState> & { id: number; team?: Team; heroClass?: HeroClass };

const match = (
	heroes: readonly Placed[],
	changes: Partial<MatchState> = {},
): MatchState => {
	const setup: MatchSetup["heroes"] = heroes.map(
		({ id, x, y, team = id === ENEMY ? "red" : "blue", heroClass = "knight" }) => ({
			id,
			x,
			y,
			team,
			heroClass,
		}),
	);
	const state = simulation.start({ seed: 1, heroes: setup });
	return {
		...state,
		heroes: state.heroes.map((hero, index) => ({ ...hero, ...heroes[index] })),
		...changes,
	};
};

const minion = (
	place: Point,
	changes: Partial<MinionState> = {},
): MinionState => ({
	id: 100,
	team: "red",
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

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false, q: false, e: false },
	...changes,
});
const press = (button: "attack" | AbilityKey): HeroInput =>
	input({ buttons: { ...input().buttons, [button]: true } });

const run = (
	state: MatchState,
	steps: number,
	inputs: HeroInputs = {},
	{ step } = simulation,
) => {
	const events: MatchEvent[] = [];
	for (let i = 0; i < steps; i++) {
		const result = step(state, inputs);
		state = result.state;
		events.push(...result.events);
	}
	return { state, events };
};
const heroOf = ({ heroes }: MatchState, id = HERO) => {
	const hero = heroes.find((each) => each.id === id);
	if (!hero) throw new Error(`Hero ${id} is gone`);
	return hero;
};
const goldOf = (state: MatchState, id = HERO) => heroOf(state, id).gold;
const gear = (changes: Partial<Gear> = {}): Gear => ({
	weapon: 0,
	armour: 0,
	boots: 0,
	...changes,
});
const dead = { health: 0, death: { elapsed: 0, duration: seconds(20) } };

/** So short that time alone brings no gold, and long enough for an attack. */
const MOMENT = 12;

describe("gold", () => {
	it("starts at nothing in every match, as does the gear", () => {
		const rich = match([
			{ id: HERO, ...IN_BASE, gold: 900, gear: gear({ boots: 2 }) },
		]);
		expect(goldOf(run(rich, 1).state)).toBe(900);

		const next = simulation.start({
			seed: 2,
			heroes: [{ id: HERO, team: "blue", heroClass: "knight", ...IN_BASE }],
		});
		expect(heroOf(next)).toMatchObject({
			gold: 0,
			gear: { weapon: 0, armour: 0, boots: 0 },
			health: balance.knight.health,
		});
	});

	it("comes with time, to the dead as well, always as a whole number", () => {
		let state = match([
			{ id: HERO, ...MIDDLE },
			{ id: ALLY, ...MIDDLE, ...dead },
		]);
		for (let i = 0; i < seconds(10); i++) {
			state = run(state, 1).state;
			expect(Number.isInteger(goldOf(state))).toBe(true);
		}

		expect(goldOf(state)).toBe(20);
		expect(goldOf(state, ALLY)).toBe(20);
		expect(goldOf(run(state, seconds(50)).state)).toBe(120);
	});

	it("comes from each enemy minion that dies nearby, in full for everyone", () => {
		const { reach } = balance.gold;
		const state = match(
			[
				{ id: HERO, ...right(-30) },
				{ id: ALLY, ...right(-reach) },
				{ id: OTHER, ...right(-reach - 1) },
				{ id: ENEMY, ...right(300) },
			],
			{ step: 1, minions: [minion(MIDDLE, { health: 1 })] },
		);
		const inputs = { [HERO]: press("attack") };
		const { state: after, events } = run(state, MOMENT, inputs, withLane);

		expect(events).toContainEqual({
			type: "minion-died",
			minionId: 100,
			killerId: HERO,
		});
		expect([HERO, ALLY, OTHER, ENEMY].map((id) => goldOf(after, id))).toEqual([
			20, 20, 0, 0,
		]);
	});

	it("comes from a minion that another one killed, but not to the dead", () => {
		const shot = {
			id: 1,
			kind: "orb",
			attackerId: 101,
			team: "blue",
			damage: 20,
			...right(-30),
			angle: 0,
			travelled: 0,
		} as const;
		const state = match(
			[
				{ id: HERO, ...right(-100) },
				{ id: ALLY, ...right(-100), ...dead },
			],
			{ step: 1, minions: [minion(MIDDLE, { health: 1 })], shots: [shot] },
		);
		const { state: after } = run(state, MOMENT, {}, withLane);

		expect(after.minions).toEqual([]);
		expect(goldOf(after)).toBe(20);
		expect(goldOf(after, ALLY)).toBe(0);
	});

	it("comes from an enemy Hero, more to the killer than to who is nearby", () => {
		const { reach } = balance.gold;
		const state = match([
			{ id: HERO, ...right(-40) },
			{ id: ALLY, ...right(-reach) },
			{ id: OTHER, ...right(-reach - 1) },
			{ id: ENEMY, ...MIDDLE, health: 1 },
		]);
		const { state: after } = run(state, MOMENT, { [HERO]: press("attack") });

		expect([HERO, ALLY, OTHER, ENEMY].map((id) => goldOf(after, id))).toEqual([
			150, 75, 0, 0,
		]);
	});

	it("doesn't come from a Hero whom a minion killed", () => {
		const shot = {
			id: 1,
			kind: "orb",
			attackerId: 101,
			team: "blue",
			damage: 20,
			...right(-30),
			angle: 0,
			travelled: 0,
		} as const;
		const state = match(
			[
				{ id: HERO, ...right(-100) },
				{ id: ENEMY, ...MIDDLE, health: 1 },
			],
			{ shots: [shot] },
		);
		const { state: after } = run(state, MOMENT);

		expect(heroOf(after, ENEMY).death).not.toBeNull();
		expect(goldOf(after)).toBe(0);
	});

	it("comes from the enemy Tower to the whole team, but not from the Core", () => {
		const below = { x: 1856, y: 120 };
		const state = match([
			{ id: HERO, ...below, health: 700 },
			{ id: ALLY, ...IN_BASE },
			{ id: OTHER, ...IN_BASE, ...dead },
			{ id: ENEMY, x: 1820, y: 1140 },
		]);
		const falling = {
			...state,
			buildings: state.buildings.map((building) => ({ ...building, health: 1 })),
		};
		const up = { ...press("attack"), aim: -Math.PI / 2 };
		const { state: after, events } = run(falling, MOMENT, { [HERO]: up });

		expect(events.some(({ type }) => type === "building-destroyed")).toBe(true);
		const all = [HERO, ALLY, OTHER, ENEMY];
		expect(all.map((id) => goldOf(after, id))).toEqual([300, 300, 300, 0]);

		const { state: end } = run(after, 60, {
			[HERO]: { ...press("attack"), aim: Math.PI / 2 },
		});
		expect(end.result?.end).toBe("core");
		expect(goldOf(end)).toBeLessThan(310);
	});
});

describe("buying gear", () => {
	const shopper = (changes: Partial<HeroState> = {}) =>
		match([{ id: HERO, ...IN_BASE, ...changes }]);
	const buy = (state: MatchState, slot: GearSlot) =>
		run(state, 1, { [HERO]: input({ buy: slot }) });
	const problem = (state: MatchState, slot: GearSlot) =>
		buyProblem(heroOf(state), slot, map.teams.blue.base);

	it("goes through the tiers in order, at their prices", () => {
		let state = shopper({ gold: 1650 + 7 });
		const steps: [Tier, number][] = [
			[1, 1407],
			[2, 907],
			[3, 7],
		];
		for (const [tier, left] of steps) {
			expect(problem(state, "weapon")).toBeNull();
			const { state: after, events } = buy(state, "weapon");
			expect(heroOf(after)).toMatchObject({
				gold: left,
				gear: { weapon: tier, armour: 0, boots: 0 },
			});
			expect(events).toContainEqual({
				type: "gear-bought",
				heroId: HERO,
				slot: "weapon",
				tier,
			});
			state = after;
		}

		expect(nextPrice(heroOf(state), "weapon")).toBeNull();
	});

	it("lets each slot go its own way", () => {
		let state = shopper({ gold: 1000 });
		for (const slot of ["boots", "armour", "boots"] as const) {
			state = buy(state, slot).state;
		}

		expect(heroOf(state)).toMatchObject({
			gold: 0,
			gear: { weapon: 0, armour: 1, boots: 2 },
		});
	});

	it.each<[string, Partial<HeroState>, string]>([
		["without enough gold", { gold: 249 }, "gold"],
		["outside the base", { gold: 5000, ...MIDDLE }, "away"],
		["in the enemy's base", { gold: 5000, x: 1820, y: 1140 }, "away"],
		["while dead", { gold: 5000, ...dead }, "dead"],
		["after the last tier", { gold: 5000, gear: gear({ armour: 3 }) }, "complete"],
	])("isn't possible %s", (_, changes, reason) => {
		const state = shopper(changes);
		const { state: after, events } = buy(state, "armour");

		expect(problem(state, "armour")).toBe(reason);
		expect(heroOf(after).gold).toBe(heroOf(state).gold);
		expect(heroOf(after).gear).toEqual(heroOf(state).gear);
		expect(events.filter(({ type }) => type === "gear-bought")).toEqual([]);
	});

	it("lasts beyond a death", () => {
		const worn = gear({ weapon: 1, armour: 2, boots: 3 });
		const state = shopper({
			gear: worn,
			gold: 40,
			health: 0,
			death: { elapsed: 0, duration: 2 },
		});
		const { state: after } = run(state, 2);

		expect(heroOf(after)).toMatchObject({
			death: null,
			gear: worn,
			gold: 40,
			health: maxHealth({ heroClass: "knight", gear: worn }),
		});
	});
});

describe("better gear", () => {
	const TIERS = [0, 1, 2, 3] as const satisfies readonly Tier[];

	/** The damage of the first hit on an enemy, by tier. */
	const damageOf = (
		heroClass: HeroClass,
		button: "attack" | AbilityKey,
		distance: number,
	) =>
		TIERS.map((weapon) => {
			const state = match([
				{ id: HERO, heroClass, ...MIDDLE, gear: gear({ weapon }) },
				{ id: ENEMY, ...right(distance) },
			]);
			const { events } = run(state, seconds(1), { [HERO]: press(button) });
			const hit = events.find(({ type }) => type === "hero-hit");
			return hit?.type === "hero-hit" ? hit.damage : undefined;
		});

	it.each<[string, HeroClass, "attack" | AbilityKey, number, number]>([
		["a Knight's swing", "knight", "attack", 50, 60],
		["a Charge", "knight", "q", 100, 60],
		["an arrow", "archer", "attack", 100, 50],
		["a Volley", "archer", "q", 100, 30],
		["a magic bolt", "mage", "attack", 100, 45],
		["a Fireball", "mage", "q", 100, 110],
		["Frost", "mage", "e", 100, 30],
	])("makes %s hurt 15%% more for each tier", (_, heroClass, button, distance, damage) => {
		expect(damageOf(heroClass, button, distance)).toEqual(
			[1, 1.15, 1.3, 1.45].map((factor) => expect.closeTo(damage * factor)),
		);
	});

	it("makes a Charge hurt minions more too", () => {
		const state = match(
			[{ id: HERO, ...MIDDLE, gear: gear({ weapon: 2 }) }],
			{ step: 1, minions: [minion(right(80))] },
		);
		const { events } = run(state, 8, { [HERO]: press("q") }, withLane);

		expect(events).toContainEqual({
			type: "minion-hit",
			minionId: 100,
			attackerId: HERO,
			damage: 78,
		});
	});

	it("gives 12% more health for each tier, at once", () => {
		const healths = (heroClass: HeroClass) =>
			TIERS.map((armour) => maxHealth({ heroClass, gear: gear({ armour }) }));
		expect(healths("knight")).toEqual([650, 728, 806, 884]);
		expect(healths("archer")).toEqual([450, 504, 558, 612]);
		expect(healths("mage")).toEqual([400, 448, 496, 544]);

		// Whoever is hurt still lacks as much as before.
		const hurt = match([{ id: HERO, ...IN_BASE, gold: 250, health: 300 }]);
		const { state } = run(hurt, 1, { [HERO]: input({ buy: "armour" }) });
		const healed = (650 * balance.hero.healing) / STEPS_PER_SECOND;
		expect(heroOf(state).health).toBeCloseTo(300 + healed + 78);
	});

	it("heals up to the new maximum, and a tenth of it each second", () => {
		const hurt = match([
			{ id: HERO, ...IN_BASE, gear: gear({ armour: 3 }), health: 100 },
		]);

		expect(heroOf(run(hurt, seconds(1)).state).health).toBeCloseTo(188.4);
		expect(heroOf(run(hurt, seconds(12)).state).health).toBe(884);
	});

	it("makes a Hero walk 5% faster for each tier, but not dash further", () => {
		const walked = TIERS.map((boots) => {
			const state = match([{ id: HERO, ...MIDDLE, gear: gear({ boots }) }]);
			const { state: after } = run(state, seconds(2), {
				[HERO]: input({ moveX: 1 }),
			});
			return heroOf(after).x - MIDDLE.x;
		});
		expect(walked).toEqual(
			[300, 315, 330, 345].map((distance) => expect.closeTo(distance)),
		);

		const state = match([
			{ id: HERO, heroClass: "archer", ...MIDDLE, gear: gear({ boots: 3 }) },
		]);
		const { state: rolled } = run(state, seconds(balance.archer.roll.time), {
			[HERO]: press("e"),
		});
		expect(heroOf(rolled).x - MIDDLE.x).toBeCloseTo(balance.archer.roll.distance);
	});
});
