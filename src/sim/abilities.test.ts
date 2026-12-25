import { describe, expect, it } from "vitest";
import { cooldownSteps } from "./abilities";
import { balance } from "./balance";
import { damageReduction, slow, stun } from "./effects";
import { minionMaxHealth } from "./minions";
import { createRandom } from "./random";
import {
	type MatchMap,
	type MatchSetup,
	STEPS_PER_SECOND,
	createSimulation,
} from "./simulation";
import type {
	AbilityKey,
	Effect,
	HeroClass,
	HeroInput,
	HeroInputs,
	MatchEvent,
	MatchState,
	MinionState,
} from "./state";
import type { Point, TileGrid } from "./tileGrid";

const HERO = 0;
const ENEMY = 1;
const ALLY = 2;
const MIDDLE = { x: 640, y: 640 };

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
const base = { width: 50, height: 50 };
/** Bases out of the way, in two corners. */
const teams: MatchMap["teams"] = {
	blue: { base: { x: 0, y: 0, ...base }, spawns: [{ x: 25, y: 10 }] },
	red: { base: { x: 1230, y: 1230, ...base }, spawns: [{ x: 1255, y: 1240 }] },
};

const seconds = (value: number) => Math.round(value * STEPS_PER_SECOND);
const degrees = (value: number) => (value * Math.PI) / 180;
const away = (angle: number, distance: number): Point => ({
	x: MIDDLE.x + Math.cos(angle) * distance,
	y: MIDDLE.y + Math.sin(angle) * distance,
});

const input = (changes: Partial<HeroInput> = {}): HeroInput => ({
	moveX: 0,
	moveY: 0,
	aim: 0,
	buttons: { attack: false, q: false, e: false },
	...changes,
});
const press = (
	button: AbilityKey | "attack",
	changes: Partial<HeroInput> = {},
): HeroInput => ({
	...input(changes),
	buttons: { ...input().buttons, [button]: true },
});

type Other = Partial<MatchSetup["heroes"][number]> & Point;

/** The player's Hero in the middle of an open field, with others around it. */
const fight = (
	heroClass: HeroClass,
	others: readonly Other[] = [],
	{ grid = field(), ...map }: Partial<MatchMap> = {},
) => {
	const simulation = createSimulation({
		grid,
		teams,
		lane: [],
		buildings: null,
		...map,
	});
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

const heroOf = (state: MatchState, heroId = HERO) => {
	const hero = state.heroes.find(({ id }) => id === heroId);
	if (!hero) throw new Error("the Hero is gone");
	return hero;
};

const withEffects = (
	state: MatchState,
	heroId: number,
	effects: readonly Effect[],
): MatchState => ({
	...state,
	heroes: state.heroes.map((hero) =>
		hero.id === heroId ? { ...hero, effects } : hero,
	),
});

/** Who lost how much health to what happened. */
const hitsIn = (events: readonly MatchEvent[]) =>
	events.flatMap((event) =>
		event.type === "hero-hit" ? [[event.heroId, event.damage]] : [],
	);

/** Uses an ability once and lets it play out. */
const use = (
	heroClass: HeroClass,
	key: AbilityKey,
	others: readonly Other[] = [],
	changes: Partial<HeroInput> = {},
	map: Partial<MatchMap> = {},
) => {
	const { state, run } = fight(heroClass, others, map);
	const pressed = run(state, 1, { [HERO]: press(key, changes) });
	const after = run(pressed.state, seconds(2));
	return {
		pressed: pressed.state,
		state: after.state,
		events: [...pressed.events, ...after.events],
	};
};

describe("cooldowns", () => {
	it.each([
		["knight", "q", "charge", 8],
		["knight", "e", "guard", 12],
		["archer", "q", "volley", 8],
		["archer", "e", "roll", 7],
		["mage", "q", "fireball", 8],
		["mage", "e", "frost", 12],
	] as const)("the %s's %s is %s, every %i s", (heroClass, key, ability, wait) => {
		const { state: start, run } = fight(heroClass);
		let state = start;
		const usedAt: number[] = [];
		for (let step = 0; step <= seconds(wait) * 2; step++) {
			const result = run(state, 1, { [HERO]: press(key) });
			state = result.state;
			for (const event of result.events) {
				if (event.type !== "ability-used") continue;
				expect(event).toEqual({ type: "ability-used", heroId: HERO, ability });
				usedAt.push(step);
			}
		}

		expect(usedAt).toEqual([0, seconds(wait), seconds(wait) * 2]);
		expect(cooldownSteps(ability)).toBe(seconds(wait));
	});

	it("are separate, so both abilities can be used at once", () => {
		const { state, run } = fight("knight");
		const both = input({ buttons: { attack: false, q: true, e: true } });
		const { state: after, events } = run(state, 1, { [HERO]: both });

		expect(events.map(({ type }) => type)).toEqual([
			"ability-used",
			"ability-used",
		]);
		expect(heroOf(after).cooldowns).toEqual({ q: seconds(8), e: seconds(12) });
	});

	it("go on while the Hero is dead", () => {
		const { state, run } = fight("knight");
		const dead: MatchState = {
			...state,
			heroes: state.heroes.map((hero) => ({
				...hero,
				health: 0,
				death: { elapsed: 0, duration: 60 },
				cooldowns: { q: 100, e: 20 },
			})),
		};

		expect(heroOf(run(dead, 60).state)).toMatchObject({
			death: null,
			cooldowns: { q: 40, e: 0 },
		});
	});
});

describe("Charge", () => {
	it("dashes 160 px towards the aim in about 0.25 s", () => {
		for (const aim of [0, 1, Math.PI]) {
			const { state, run } = fight("knight");
			const pressed = run(state, 1, { [HERO]: press("q", { aim }) });
			// Turning or walking afterwards changes nothing.
			const turned = { [HERO]: input({ aim: 2, moveY: -1 }) };
			const { state: after } = run(pressed.state, 7, turned);

			expect(heroOf(after).x).toBeCloseTo(away(aim, 160).x);
			expect(heroOf(after).y).toBeCloseTo(away(aim, 160).y);
			expect(heroOf(after).dash).toBeNull();
		}
	});

	it("stops at the first enemy Hero, for 60 damage and a stun of 0.75 s", () => {
		const { state, events } = use("knight", "q", [
			{ id: 12, ...away(0, 150) },
			{ id: 11, ...away(0, 100) },
		]);

		expect(hitsIn(events)).toEqual([[11, 60]]);
		// The two bodies are 32 px wide and just touch.
		expect(heroOf(state).x).toBeCloseTo(MIDDLE.x + 100 - 32);
	});

	it("reaches an enemy at the end of its way, and nobody further away", () => {
		expect(hitsIn(use("knight", "q", [away(0, 191)]).events)).toHaveLength(1);
		expect(hitsIn(use("knight", "q", [away(0, 193)]).events)).toEqual([]);
	});

	it("hits an enemy in the same place, but none behind it", () => {
		expect(hitsIn(use("knight", "q", [MIDDLE]).events)).toHaveLength(1);

		const { state, events } = use("knight", "q", [away(Math.PI, 20)]);
		expect(hitsIn(events)).toEqual([]);
		expect(heroOf(state).x).toBeCloseTo(MIDDLE.x + 160);
	});

	it("passes allies, the dead and enemies beside its way", () => {
		const { state, events } = use("knight", "q", [
			{ id: ALLY, team: "blue", ...away(0, 60) },
			{ x: MIDDLE.x + 60, y: MIDDLE.y + 33 },
		]);
		expect(hitsIn(events)).toEqual([]);
		expect(heroOf(state).x).toBeCloseTo(MIDDLE.x + 160);

		const { state: start, run } = fight("knight", [away(0, 60)]);
		const dead: MatchState = {
			...start,
			heroes: start.heroes.map((hero) =>
				hero.id === ENEMY
					? { ...hero, health: 0, death: { elapsed: 0, duration: 300 } }
					: hero,
			),
		};
		const passed = run(dead, 8, { [HERO]: press("q") });
		expect(heroOf(passed.state).x).toBeCloseTo(MIDDLE.x + 160);
	});

	it("hits both Knights who charge at each other", () => {
		for (const distance of [40, 100, 137, 190, 300]) {
			const { state, run } = fight("knight", [away(0, distance)]);
			const { events } = run(state, 10, {
				[HERO]: press("q"),
				[ENEMY]: press("q", { aim: Math.PI }),
			});

			expect(hitsIn(events)).toEqual([
				[HERO, 60],
				[ENEMY, 60],
			]);
		}
	});
});

describe("dashes and walls", () => {
	/** Where a wall in these columns or rows leaves a Hero who dashes at it. */
	const dash = (
		heroClass: "knight" | "archer",
		angle: number,
		isWall: (column: number, row: number) => boolean,
	) => {
		const [key, steps] = [heroClass === "knight" ? "q" : "e", 8] as const;
		const { state, run } = fight(heroClass, [], { grid: field(isWall) });
		const pressed = run(state, 1, { [HERO]: press(key, { aim: angle }) });
		return heroOf(run(pressed.state, steps).state);
	};

	it.each(["knight", "archer"] as const)("stop the %s right at a wall", (heroClass) => {
		// The body goes 16 px to each side, and 32 px down from the position.
		const right = dash(heroClass, 0, (column) => column === 23);
		expect(right).toMatchObject({ x: 23 * 32 - 16, y: 640, dash: null });
		const left = dash(heroClass, Math.PI, (column) => column === 16);
		expect(left.x).toBe(17 * 32 + 16);
		expect(left.y).toBeCloseTo(640);
		const down = dash(heroClass, Math.PI / 2, (_, row) => row === 23);
		expect(down.y).toBe(23 * 32 - 32);
		const up = dash(heroClass, -Math.PI / 2, (_, row) => row === 17);
		expect(up.y).toBe(18 * 32);
	});

	it("stop where they meet the wall, without sliding along it", () => {
		const { x, y } = dash("knight", degrees(30), (column) => column === 22);
		const across = 22 * 32 - 16 - MIDDLE.x;

		expect(x).toBeCloseTo(MIDDLE.x + across);
		expect(y).toBeCloseTo(MIDDLE.y + across * Math.tan(degrees(30)), 1);
	});

	it("never end inside a wall or behind it, in any direction", () => {
		// A closed room of 5×5 tiles, whose walls are thinner than a dash is long.
		const isWall = (column: number, row: number) =>
			Math.max(Math.abs(column - 20), Math.abs(row - 20)) === 3;
		for (let angle = 0; angle < 360; angle += 7) {
			for (const heroClass of ["knight", "archer"] as const) {
				const { x, y } = dash(heroClass, degrees(angle), isWall);

				expect(x - 16).toBeGreaterThanOrEqual(18 * 32 - 1e-6);
				expect(x + 16).toBeLessThanOrEqual(23 * 32 + 1e-6);
				expect(y).toBeGreaterThanOrEqual(18 * 32 - 1e-6);
				expect(y + 32).toBeLessThanOrEqual(23 * 32 + 1e-6);
			}
		}
	});

	it("let the Hero walk along the wall afterwards", () => {
		const { state, run } = fight("knight", [], {
			grid: field((column) => column === 22),
		});
		const aim = degrees(20);
		const pressed = run(state, 1, { [HERO]: press("q", { aim }) });
		const stopped = run(pressed.state, 8).state;
		const walked = run(stopped, 30, { [HERO]: input({ moveY: 1 }) }).state;

		expect(heroOf(walked).y).toBeCloseTo(heroOf(stopped).y + 150);
	});

	it("stop at buildings, and at the enemy only if no wall comes first", () => {
		const ground = { x: 736, y: 608, width: 96, height: 96 };
		const far = { x: 1000, y: 100, width: 32, height: 32 };
		const buildings = {
			blue: { tower: far, core: far },
			red: { tower: ground, core: far },
		};
		const { state, events } = use("knight", "q", [away(0, 180)], {}, { buildings });

		expect(heroOf(state).x).toBe(736 - 16);
		// The Tower hits the Knight, but the Knight hits nobody.
		expect(hitsIn(events).map(([heroId]) => heroId)).not.toContain(ENEMY);
	});
});

describe("Roll", () => {
	it("moves 140 px in the direction of movement, whatever the aim", () => {
		for (const [moveX, moveY, angle] of [
			[1, 0, 0],
			[-1, 0, Math.PI],
			[1, 1, degrees(45)],
			[0, -1, degrees(-90)],
		] as const) {
			const { state, run } = fight("archer");
			const pressed = run(state, 1, {
				[HERO]: press("e", { moveX, moveY, aim: 2 }),
			});
			const { state: after } = run(pressed.state, 7);

			expect(heroOf(after).x).toBeCloseTo(away(angle, 140).x);
			expect(heroOf(after).y).toBeCloseTo(away(angle, 140).y);
			expect(heroOf(after).dash).toBeNull();
			expect(heroOf(run(after, 5).state).x).toBe(heroOf(after).x);
		}
	});

	it("goes towards the aim without a movement", () => {
		const { state } = use("archer", "e", [], { aim: 1 });

		expect(heroOf(state).x).toBeCloseTo(away(1, 140).x);
	});

	it("passes enemies, and lets an attack go on", () => {
		const { state, run } = fight("archer", [away(0, 60)]);
		const clicked = run(state, 1, { [HERO]: press("attack", { aim: 1 }) });
		const rolling = run(clicked.state, 8, { [HERO]: press("e", { moveX: 1 }) });

		expect(heroOf(rolling.state).x).toBeCloseTo(MIDDLE.x + 140);
		expect(rolling.events.map(({ type }) => type)).toEqual([
			"ability-used",
			"shot-fired",
		]);
	});
});

describe("Volley", () => {
	it("shoots five arrows in a fan of 40°, 0.25 s after the key", () => {
		const { state, run } = fight("archer");
		const aim = 0.5;
		const pressed = run(state, 1, { [HERO]: press("q", { aim }) });
		expect(run(pressed.state, 6).state.shots).toEqual([]);
		const { shots } = run(pressed.state, 7).state;

		expect(shots).toHaveLength(5);
		for (const [index, side] of [-20, -10, 0, 10, 20].entries()) {
			expect(shots[index]).toMatchObject({ kind: "arrow", damage: 30 });
			expect(shots[index]?.angle).toBeCloseTo(aim + degrees(side));
		}
	});

	it("deals 30 with each arrow, up to 350 px away", () => {
		const targets = [-20, -10, 0, 10, 20].map((side, index) => ({
			id: 10 + index,
			...away(degrees(side), 300),
		}));
		const { events } = use("archer", "q", targets);

		expect(hitsIn(events).sort()).toEqual(targets.map(({ id }) => [id, 30]));
		expect(hitsIn(use("archer", "q", [away(0, 30)]).events)).toHaveLength(5);
		expect(hitsIn(use("archer", "q", [away(0, 370)]).events)).toEqual([]);
	});

	it("takes the place of an attack, and the next one waits for it", () => {
		const { state, run } = fight("archer");
		const clicked = run(state, 5, { [HERO]: press("attack") });
		const pressed = run(clicked.state, 1, {
			[HERO]: input({ buttons: { attack: true, q: true, e: false } }),
		});
		const { events } = run(pressed.state, seconds(1), {
			[HERO]: press("attack"),
		});

		expect(events.map(({ type }) => type)).toEqual([
			...Array.from({ length: 5 }, () => "shot-fired"),
			"attack-started",
		]);
	});
});

describe("Fireball", () => {
	const explosions = (events: readonly MatchEvent[]) =>
		events.filter((event) => event.type === "fireball-exploded");

	it("explodes on the first enemy, for 110 to everyone within 80 px", () => {
		const target = away(0, 200);
		const { events } = use("mage", "q", [
			{ id: 11, ...target },
			// The explosion is at the near side of the first, 16 px before it.
			{ id: 12, x: target.x - 16, y: target.y + 79 },
			{ id: 13, x: target.x - 16, y: target.y - 81 },
			{ id: 14, x: target.x + 63, y: target.y },
			{ id: 15, x: target.x + 65, y: target.y },
			{ id: ALLY, team: "blue", x: target.x, y: target.y + 40 },
		]);

		expect(hitsIn(events)).toEqual([
			[11, 110],
			[12, 110],
			[14, 110],
		]);
		expect(explosions(events)).toMatchObject([
			{ attackerId: HERO, x: target.x - 16, y: target.y },
		]);
	});

	it("explodes at 350 px if it meets nobody", () => {
		// Beside its way, but close to where it ends.
		const { events } = use("mage", "q", [{ x: MIDDLE.x + 350, y: MIDDLE.y + 75 }]);

		expect(explosions(events)).toHaveLength(1);
		expect(explosions(events)[0]?.x).toBeCloseTo(MIDDLE.x + 350);
		expect(hitsIn(events)).toEqual([[ENEMY, 110]]);
	});

	it("explodes at a wall", () => {
		const { events } = use("mage", "q", [], {}, {
			grid: field((column) => column === 24),
		});

		expect(explosions(events)[0]?.x).toBeCloseTo(24 * 32);
	});

	it("damages a Tower, and no Core behind it", () => {
		const buildings = {
			blue: {
				tower: { x: 0, y: 1200, width: 32, height: 32 },
				core: { x: 64, y: 1200, width: 32, height: 32 },
			},
			red: {
				tower: { x: 800, y: 608, width: 96, height: 96 },
				core: { x: 800, y: 704, width: 96, height: 96 },
			},
		};
		const { events } = use("mage", "q", [], {}, { buildings });

		expect(events.filter(({ type }) => type === "building-hit")).toMatchObject([
			{ attackerId: HERO, damage: 110 },
		]);
	});
});

describe("Frost", () => {
	it("takes 30 and 40% of their speed from enemies within 140 px, for 3 s", () => {
		const { state, run } = fight("mage", [
			{ id: 11, ...away(1, 139) },
			{ id: 12, ...away(2, 141) },
			{ id: ALLY, team: "blue", ...away(3, 50) },
		]);
		const frozen = run(state, 1, { [HERO]: press("e") });
		expect(hitsIn(frozen.events)).toEqual([[11, 30]]);

		const walking = { 11: input({ moveX: 1 }), 12: input({ moveX: 1 }) };
		const slowed = run(frozen.state, seconds(3), walking).state;
		const walked = (after: MatchState, before: MatchState, id: number) =>
			heroOf(after, id).x - heroOf(before, id).x;
		expect(walked(slowed, frozen.state, 11)).toBeCloseTo(450 * 0.6);
		expect(walked(slowed, frozen.state, 12)).toBeCloseTo(450);

		const later = run(slowed, seconds(1), walking).state;
		expect(walked(later, slowed, 11)).toBeCloseTo(150);
	});

	it("does not interrupt an attack", () => {
		const { state, run } = fight("mage");
		const clicked = run(state, 1, { [HERO]: press("attack") });
		const { events } = run(clicked.state, 7, { [HERO]: press("e") });

		expect(events.map(({ type }) => type)).toContain("shot-fired");
	});
});

describe("Guard", () => {
	const guarded = (wait: number) => {
		const { state, run } = fight("knight", [{ heroClass: "archer", ...away(0, 30) }]);
		const pressed = run(state, 1, { [HERO]: press("e") });
		// An arrow at this distance hits in the step in which it is shot.
		const waited = run(pressed.state, wait - 8);
		const shot = { [ENEMY]: press("attack", { aim: Math.PI }) };
		const { events, state: after } = run(waited.state, 8, shot);
		return { hits: hitsIn(events), after };
	};

	it("takes 60% off all damage for 3 s", () => {
		const { hits, after } = guarded(seconds(3) - 1);

		expect(hits).toEqual([[HERO, 20]]);
		expect(heroOf(after).health).toBe(balance.knight.health - 20);
		// The score counts what was really lost.
		expect(heroOf(after, ENEMY).damage).toBe(20);
		expect(guarded(seconds(3)).hits).toEqual([[HERO, 50]]);
	});

	it("already helps against what hits in the same step", () => {
		const { state, run } = fight("knight", [{ heroClass: "mage", ...away(0, 50) }]);
		const { events } = run(state, 1, {
			[HERO]: press("e"),
			[ENEMY]: press("e"),
		});

		expect(hitsIn(events)).toEqual([[HERO, 12]]);
	});
});

describe("a stunned Hero", () => {
	const everything = input({
		moveX: 1,
		aim: 1,
		buttons: { attack: true, q: true, e: true },
	});

	it("can't move, turn, attack or use abilities until it is over", () => {
		for (const heroClass of ["knight", "archer", "mage"] as const) {
			const { state, run } = fight("knight", [{ heroClass, ...away(0, 60) }]);
			const hit = run(state, 3, { [HERO]: press("q") }).state;
			expect(heroOf(hit, ENEMY).effects).toMatchObject([{ kind: "stun" }]);
			const before = heroOf(hit, ENEMY);
			const left = before.effects[0]?.remaining ?? 0;

			const held = run(hit, left, { [ENEMY]: everything });
			expect(held.events).toEqual([]);
			expect(heroOf(held.state, ENEMY)).toMatchObject({
				x: before.x,
				y: before.y,
				aim: before.aim,
				moving: false,
				attack: null,
				cooldowns: { q: 0, e: 0 },
				effects: [],
			});
			const free = run(held.state, 1, { [ENEMY]: everything });
			expect(free.events.map(({ type }) => type)).toContain("ability-used");
		}
	});

	it("is stunned for 0.75 s by a Charge", () => {
		const { state, run } = fight("knight", [away(0, 32)]);
		const { effects } = heroOf(run(state, 1, { [HERO]: press("q") }).state, ENEMY);

		expect(effects).toEqual([stun(0.75)]);
		expect(effects[0]?.remaining).toBe(seconds(0.75));
	});

	it("loses the attack and the dash it was busy with", () => {
		const { state, run } = fight("archer");
		const clicked = run(state, 3, { [HERO]: press("attack") }).state;
		const rolling = run(clicked, 2, { [HERO]: press("e") }).state;
		const { x } = heroOf(rolling);
		const { state: after, events } = run(
			withEffects(rolling, HERO, [stun(0.5)]),
			seconds(2),
		);

		expect(events).toEqual([]);
		expect(heroOf(after).x).toBe(x);
	});

	it("still has cooldowns that go on", () => {
		const { state, run } = fight("knight");
		const used = run(state, 1, { [HERO]: press("e") }).state;
		const after = run(withEffects(used, HERO, [stun(1)]), 30).state;

		expect(heroOf(after).cooldowns.e).toBe(seconds(12) - 30);
	});
});

describe("overlapping effects", () => {
	const walked = (effects: readonly Effect[], time: number) => {
		const { state, run } = fight("knight");
		const walking = { [HERO]: input({ moveX: 1 }) };
		const { state: after } = run(
			withEffects(state, HERO, effects),
			seconds(time),
			walking,
		);
		return heroOf(after).x - MIDDLE.x;
	};

	it("of the same kind: only the strongest counts, then the one that is left", () => {
		expect(walked([slow(0.4, 2), slow(0.4, 2)], 2)).toBeCloseTo(300 * 0.6);
		expect(walked([slow(0.2, 2), slow(0.5, 1)], 3)).toBeCloseTo(
			150 * 0.5 + 150 * 0.8 + 150,
		);
	});

	it("stuns: last as long as the longest, not the sum", () => {
		expect(walked([stun(0.5), stun(1)], 1)).toBe(0);
		expect(walked([stun(0.5), stun(1)], 2)).toBeCloseTo(150);
	});

	it("a slow goes on during a stun", () => {
		expect(walked([slow(0.4, 2), stun(1)], 3)).toBeCloseTo(150 * 0.6 + 150);
	});

	it("a slow and an attack both slow a Hero down", () => {
		const { state, run } = fight("archer");
		const { state: after } = run(withEffects(state, HERO, [slow(0.4, 2)]), 30, {
			[HERO]: press("attack", { moveX: 1 }),
		});

		expect(heroOf(after).x - MIDDLE.x).toBeCloseTo(150 * 0.6 * 0.6);
	});

	it("a slow doesn't shorten a dash", () => {
		const { state, run } = fight("knight");
		const slowed = withEffects(state, HERO, [slow(0.4, 2)]);
		const { state: after } = run(slowed, 8, { [HERO]: press("q") });

		expect(heroOf(after).x).toBeCloseTo(MIDDLE.x + 160);
	});

	it("a guarded Knight who is charged takes less damage and the whole stun", () => {
		const { state, run } = fight("knight", [away(0, 32)]);
		const guarded = withEffects(state, ENEMY, [
			damageReduction(0.6, 2),
			damageReduction(0.3, 2),
		]);
		const { state: after, events } = run(guarded, 1, { [HERO]: press("q") });

		expect(hitsIn(events)).toEqual([[ENEMY, 24]]);
		expect(heroOf(after, ENEMY).effects).toContainEqual(stun(0.75));
	});

	it("end with the Hero's death", () => {
		const { state, run } = fight("mage", [away(0, 50)]);
		const weak: MatchState = {
			...state,
			heroes: state.heroes.map((hero) => ({ ...hero, health: 20 })),
		};
		const { state: after } = run(withEffects(weak, ENEMY, [stun(5)]), 1, {
			[HERO]: press("e"),
		});

		expect(heroOf(after, ENEMY).death).not.toBeNull();
		expect(heroOf(after, ENEMY).effects).toEqual([]);
	});
});

describe("stepping one Hero alone", () => {
	it("does the same as a whole step, and tells the same", () => {
		const walls = field((column, row) => column === 24 || row === 16);
		const { step, stepHero, start } = createSimulation({
			grid: walls,
			teams,
			lane: [],
			buildings: null,
		});
		const side = (random: () => number) =>
			(Math.floor(random() * 3) - 1) as -1 | 0 | 1;
		for (const heroClass of ["knight", "archer", "mage"] as const) {
			const random = createRandom(5);
			let state = start({
				seed: 1,
				heroes: [
					{ id: HERO, team: "blue", heroClass, ...MIDDLE },
					{ id: ENEMY, team: "red", heroClass: "knight", x: 560, y: 640 },
				],
			});
			state = withEffects(state, HERO, [stun(0.5), slow(0.4, 3)]);
			let alone = heroOf(state);
			let does = input();
			for (let turn = 0; turn < 900; turn++) {
				if (turn % 10 === 0) {
					does = input({
						moveX: side(random),
						moveY: side(random),
						aim: random() * 6,
						buttons: {
							attack: random() < 0.3,
							q: random() < 0.3,
							e: random() < 0.3,
						},
					});
				}
				const one = stepHero(alone, does, state);
				const all = step(state, { [HERO]: does });
				state = all.state;
				alone = one.hero;

				const { gold, damage, ...whole } = heroOf(state);
				expect(alone).toMatchObject(whole);
				const own = all.events.filter(
					({ type }) => type === "attack-started" || type === "ability-used",
				);
				expect(one.events).toEqual(own);
			}
			expect(alone.x).not.toBe(MIDDLE.x);
		}
	});

	it("neither brings the dead back nor lets them do anything", () => {
		const { stepHero, start } = createSimulation({
			grid: field(),
			teams,
			lane: [],
			buildings: null,
		});
		const state = start({
			seed: 1,
			heroes: [{ id: HERO, team: "blue", heroClass: "knight", ...MIDDLE }],
		});
		const death = { elapsed: 0, duration: 3 };
		let hero = { ...heroOf(state), health: 0, death };
		for (let turn = 0; turn < 10; turn++) {
			const after = stepHero(hero, press("attack", { moveX: 1 }), state);
			expect(after.events).toEqual([]);
			hero = { ...after.hero, death: after.hero.death ?? death };
			expect(after.hero).toMatchObject({ ...MIDDLE, health: 0, attack: null });
			expect(after.hero.death?.elapsed).toBeLessThan(3);
		}
	});
});

describe("minions", () => {
	const minion = (id: number, place: Point): MinionState => ({
		id,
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
	});
	const lane = [
		{ x: 100, y: 200 },
		{ x: 1180, y: 200 },
	];
	const withMinions = (
		heroClass: HeroClass,
		place: Point,
		minions: MinionState[],
	) => {
		const { state, run } = fight(heroClass, [], { lane });
		return {
			run,
			state: {
				...state,
				// Just after a wave, so that the next one is far away.
				step: 1,
				minions,
				heroes: state.heroes.map((hero) => ({ ...hero, ...place })),
			},
		};
	};

	it("are damaged and slowed by Frost", () => {
		// Too far from the Mage to see it once it walks away.
		const { state, run } = withMinions("mage", { x: 700, y: 330 }, [
			minion(50, { x: 700, y: 200 }),
			minion(51, { x: 300, y: 200 }),
		]);
		const frozen = run(state, 1, { [HERO]: press("e") }).state;
		expect(frozen.minions.map(({ health }) => health)).toEqual([220, 250]);

		// Nobody is around any more, so both walk along the lane.
		const alone = { ...frozen, heroes: [] };
		const after = run(alone, 30).state.minions;
		const walked = after.map(({ x }, index) => (frozen.minions[index]?.x ?? 0) - x);
		expect(walked[0]).toBeCloseTo(balance.minion.speed * 0.6, 0);
		expect(walked[1]).toBeCloseTo(balance.minion.speed, 0);
	});

	/** Which minions lost how much health. */
	const minionHits = (events: readonly MatchEvent[]) =>
		events.flatMap((event) =>
			event.type === "minion-hit" ? [[event.minionId, event.damage]] : [],
		);

	it("don't stop a Charge, but each takes 60 from it once", () => {
		const { state, run } = withMinions("knight", MIDDLE, [
			minion(50, { x: 645, y: 640 }),
			minion(51, { x: 720, y: 650 }),
			minion(52, { x: 790, y: 640 }),
			// Behind the Knight, beside the way, beyond its end, and an ally.
			minion(53, { x: 600, y: 640 }),
			minion(54, { x: 720, y: 720 }),
			minion(55, { x: 900, y: 640 }),
			{ ...minion(56, { x: 720, y: 640 }), team: "blue" },
		]);
		const { state: after, events } = run(state, 8, { [HERO]: press("q") });

		expect(heroOf(after).x).toBeCloseTo(MIDDLE.x + 160);
		const byKnight = events.filter(
			(event) => "attackerId" in event && event.attackerId === HERO,
		);
		expect(minionHits(byKnight)).toEqual([
			[50, 60],
			[51, 60],
			[52, 60],
		]);
	});

	it("are safe from a Charge behind the Hero or wall that stops it", () => {
		const behind = minion(50, { x: 780, y: 640 });
		const { state, run } = withMinions("knight", MIDDLE, [behind]);
		const enemy = { ...heroOf(state), id: ENEMY, team: "red" as const, x: 710 };
		const guarded = { ...state, heroes: [...state.heroes, enemy] };
		const stopped = run(guarded, 8, { [HERO]: press("q") });
		expect(hitsIn(stopped.events)).toContainEqual([ENEMY, 60]);
		expect(minionHits(stopped.events)).toEqual([]);

		const walled = fight("knight", [], {
			lane,
			grid: field((column) => column === 22),
		});
		const { events } = walled.run(
			{ ...walled.state, step: 1, minions: [behind] },
			8,
			{ [HERO]: press("q") },
		);
		expect(minionHits(events)).toEqual([]);
	});

	it("are not hurt by a Roll", () => {
		const { state, run } = withMinions("archer", MIDDLE, [
			minion(50, { x: 700, y: 640 }),
		]);
		const { events } = run(state, 8, { [HERO]: press("e") });

		expect(minionHits(events)).toEqual([]);
	});

	it("do nothing while they are stunned", () => {
		const { state, run } = withMinions("knight", { x: 730, y: 200 }, [
			{ ...minion(50, { x: 700, y: 200 }), effects: [stun(1)] },
		]);
		const stunned = run(state, 30);
		expect(stunned.events).toEqual([]);
		expect(stunned.state.minions[0]?.x).toBe(700);
		expect(run(stunned.state, 1).events).toMatchObject([{ type: "hero-hit" }]);
	});
});

describe("a Tower", () => {
	it("turns on a Hero whose ability hits an ally of it", () => {
		const size = { width: 96, height: 96 };
		const buildings = {
			blue: { tower: { x: 0, y: 1100, ...size }, core: { x: 0, y: 1000, ...size } },
			red: {
				tower: { x: 704, y: 416, ...size },
				core: { x: 1100, y: 100, ...size },
			},
		};
		const { state, run } = fight("mage", [away(0, 100)], { buildings });
		const { state: after } = run(state, 1, { [HERO]: press("e") });
		const tower = after.buildings.find(
			({ team, kind }) => team === "red" && kind === "tower",
		);

		expect(tower?.target).toEqual({ id: HERO, provoked: true });
	});
});
