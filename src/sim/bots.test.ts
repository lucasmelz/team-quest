import { describe, expect, it } from "vitest";
import { balance } from "./balance";
import { type Difficulty, createBots } from "./bots";
import { minionMaxHealth } from "./minions";
import { createRandom } from "./random";
import {
	type MatchSetup,
	STEPS_PER_SECOND,
	createSimulation,
} from "./simulation";
import type {
	HeroClass,
	HeroInput,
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
const base = { y: 560, width: 200, height: 192 };
const map = {
	grid,
	lane: [
		{ x: 192, y: LANE_Y },
		{ x: 1728, y: LANE_Y },
	],
	teams: {
		blue: { base: { x: 0, ...base }, spawns: [{ x: 32, y: LANE_Y }] },
		red: { base: { x: 1720, ...base }, spawns: [{ x: 1888, y: LANE_Y }] },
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
const bots = createBots(map);

const BOT = 0;
const ENEMY = 1;
const OTHER = 2;
/** The middle of the lane, out of the range of both Towers. */
const MIDDLE = { x: 960, y: LANE_Y };
/** The middle of the Red Tower, at the height of positions. */
const TOWER = { x: 1424, y: 480 };
const right = (distance: number): Point => ({
	x: MIDDLE.x + distance,
	y: MIDDLE.y,
});

type Placed = Partial<HeroState> & Point & { id: number };

/** A match just after a wave, so that the next one is far away. */
const match = (
	heroes: readonly Placed[],
	minions: readonly MinionState[] = [],
): MatchState => {
	const setup: MatchSetup["heroes"] = heroes.map((hero) => ({
		id: hero.id,
		x: hero.x,
		y: hero.y,
		team: hero.team ?? (hero.id === BOT ? "blue" : "red"),
		heroClass: hero.heroClass ?? "knight",
	}));
	const state = simulation.start({ seed: 1, heroes: setup });
	return {
		...state,
		step: 1,
		nextMinionId: 1000,
		heroes: state.heroes.map((hero, index) => ({ ...hero, ...heroes[index] })),
		minions,
	};
};

const minion = (id: number, team: Team, place: Point): MinionState => ({
	id,
	team,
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

/** Dice that make a bot do at once what it wants to, with a perfect aim. */
const eager = () => {
	const dice = [0, 0, 0.5, 0.5];
	let thrown = 0;
	return () => dice[thrown++ % dice.length] ?? 0;
};
const ask = (state: MatchState, difficulty: Difficulty = "difficult"): HeroInput =>
	bots.chooseInput(state, BOT, difficulty, eager());

/** Lets the bot play alone for some seconds. Everyone else stands still. */
const watch = (
	start: MatchState,
	seconds: number,
	onStep: (state: MatchState, events: readonly MatchEvent[]) => void = () => {},
	difficulty: Difficulty = "difficult",
) => {
	const rng = createRandom(1);
	let state = start;
	for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
		const input = bots.chooseInput(state, BOT, difficulty, rng);
		const result = simulation.step(state, { [BOT]: input });
		state = result.state;
		onStep(state, result.events);
	}
	return state;
};
const botOf = ({ heroes }: MatchState) => {
	const bot = heroes.find(({ id }) => id === BOT);
	if (!bot) throw new Error("the bot is gone");
	return bot;
};
const distance = (from: Point, to: Point) =>
	Math.hypot(to.x - from.x, to.y - from.y);

describe("on the lane", () => {
	it.each(["knight", "archer", "mage"] as const)("the %s follows its wave", (heroClass) => {
		const front = { ...minion(100, "blue", right(0)), kind: "melee" as const };
		const behind = { id: BOT, heroClass, x: 400, y: LANE_Y };
		expect(ask(match([behind], [front]))).toMatchObject({ moveX: 1 });

		const ahead = { ...behind, x: MIDDLE.x + 150 };
		expect(ask(match([ahead], [front]))).toMatchObject({ moveX: -1 });
	});

	it("keeps up with its wave without stopping in every other step", () => {
		const wave = minion(100, "blue", { x: 700, y: LANE_Y });
		const start = match([{ id: BOT, x: 600, y: LANE_Y }], [wave]);
		let changes = 0;
		let wasMoving = false;
		const end = watch(start, 6, (state) => {
			const { moving } = botOf(state);
			if (moving !== wasMoving) changes++;
			wasMoving = moving;
		});

		// The minion walks all the time, and the bot stays with it.
		expect(end.minions[0]?.x).toBeGreaterThan(1100);
		expect(distance(botOf(end), end.minions[0] ?? wave)).toBeLessThan(150);
		expect(changes).toBeLessThan(16);
	});

	it("stands still at its post, even with the fastest boots", () => {
		const gear = { weapon: 0, armour: 0, boots: 3 } as const;
		// Its last step can end anywhere around the post.
		for (let x = 700; x < 706; x += 0.5) {
			const there = watch(match([{ id: BOT, x, y: LANE_Y, gear }]), 3);
			const { moving } = botOf(watch(there, 0.1));
			expect(moving, `from ${x}`).toBe(false);
		}
	});

	it("waits at its own Tower without a wave", () => {
		const start = match([{ id: BOT, ...MIDDLE }]);
		const bot = botOf(watch(start, 8));

		expect(Math.abs(bot.x - 496)).toBeLessThan(100);
		expect(bot.moving).toBe(false);
	});
});

describe("attacking", () => {
	it.each([
		["knight", 50],
		["archer", 250],
		["mage", 200],
	] as const)("the %s attacks an enemy in range", (heroClass, away) => {
		const { aim, buttons } = ask(
			match([
				{ id: BOT, heroClass, ...MIDDLE },
				{ id: ENEMY, ...right(-away) },
			]),
		);

		expect(buttons.attack).toBe(true);
		expect(Math.abs(aim)).toBeCloseTo(Math.PI);
	});

	it("walks up to an enemy who is a little too far away", () => {
		const start = match(
			[
				{ id: BOT, ...MIDDLE },
				{ id: ENEMY, ...right(-200) },
			],
			// Its wave alone would make it stay.
			[minion(100, "blue", MIDDLE)],
		);
		expect(ask(start)).toMatchObject({ moveX: -1, buttons: { attack: false } });
	});

	it("prefers Heroes to minions, and the weakest Hero to the others", () => {
		const above = { x: MIDDLE.x, y: MIDDLE.y - 200 };
		const strong = { id: ENEMY, ...right(200) };
		const near = minion(100, "red", right(-150));
		const bot = { id: BOT, heroClass: "archer", ...MIDDLE } as const;

		expect(ask(match([bot, strong], [near])).aim).toBeCloseTo(0);
		const weak = { id: OTHER, ...above, health: 200 };
		expect(ask(match([bot, strong, weak], [near])).aim).toBeCloseTo(-Math.PI / 2);
		expect(ask(match([bot], [near])).aim).toBeCloseTo(Math.PI);
	});

	it("doesn't shoot at an enemy behind a wall", () => {
		const walled = {
			...map,
			grid: {
				...grid,
				// A wall of one column, just to the right of the middle.
				solid: grid.solid.map((_, tile) => tile % 60 === 32),
			},
		};
		const state = match([
			{ id: BOT, heroClass: "archer", ...MIDDLE },
			{ id: ENEMY, ...right(200) },
		]);
		const input = createBots(walled).chooseInput(state, BOT, "difficult", eager());

		expect(input.buttons.attack).toBe(false);
	});
});

describe("health", () => {
	const facing = (health: number) =>
		match([
			{ id: BOT, ...MIDDLE, health: balance.knight.health * health },
			{ id: ENEMY, ...right(45) },
		]);

	it("goes home below 30%, without attacking on the way", () => {
		expect(ask(facing(0.31))).toMatchObject({ moveX: 0, buttons: { attack: true } });
		expect(ask(facing(0.29))).toMatchObject({
			moveX: -1,
			buttons: { attack: false },
		});
	});

	it("heals in base before it leaves again", () => {
		let leftWith = 0;
		watch(match([{ id: BOT, ...MIDDLE, health: 100 }]), 25, (state) => {
			const { x, health } = botOf(state);
			const isAtHome = x < base.width;
			if (!isAtHome && health > 100) leftWith ||= health;
		});

		expect(leftWith).toBeGreaterThanOrEqual(
			balance.knight.health * balance.bot.healedHealth,
		);
	});
});

describe("gold", () => {
	const HOME = { x: 100, y: LANE_Y };
	const shopping = (
		heroClass: HeroClass,
		{ gold, place = HOME }: { gold: number; place?: Point },
	) => ask(match([{ id: BOT, heroClass, ...place, gold }]));

	it.each(["knight", "archer", "mage"] as const)(
		"goes into the %s's first purchase once there is enough of it",
		(heroClass) => {
			const [first] = balance.bot.purchases[heroClass];
			expect(shopping(heroClass, { gold: 250 }).buy).toBe(first);
			expect(shopping(heroClass, { gold: 249 }).buy).toBeUndefined();
			expect(shopping(heroClass, { gold: 250, place: MIDDLE }).buy).toBeUndefined();
		},
	);

	it.each(["knight", "archer", "mage"] as const)(
		"buys everything for the %s in a fixed order",
		(heroClass) => {
			const bought: string[] = [];
			watch(match([{ id: BOT, heroClass, ...HOME, gold: 4950 }]), 1, (_, events) => {
				for (const event of events) {
					if (event.type === "gear-bought") bought.push(event.slot);
				}
			});

			expect(bought).toEqual(balance.bot.purchases[heroClass]);
			for (const slot of ["weapon", "armour", "boots"]) {
				expect(bought.filter((each) => each === slot)).toHaveLength(3);
			}
		},
	);

	it("is saved up for the next purchase, even if another would do", () => {
		const gear = { weapon: 1, armour: 1, boots: 0 } as const;
		const state = (gold: number) => match([{ id: BOT, ...HOME, gold, gear }]);

		// A Knight wants the second armour before the first boots.
		expect(ask(state(499)).buy).toBeUndefined();
		expect(ask(state(500)).buy).toBe("armour");
	});
});

describe("the enemy Tower", () => {
	const { range } = balance.tower;

	it.each(["knight", "archer", "mage"] as const)("scares the %s without minions", (heroClass) => {
		// An enemy in front of the Tower to lure it in.
		const lure = { id: ENEMY, x: TOWER.x - range + 60, y: LANE_Y };
		const start = match([{ id: BOT, heroClass, ...MIDDLE }, lure]);
		watch(start, 20, (state) => {
			expect(distance(botOf(state), TOWER)).toBeGreaterThan(range);
		});
	});

	it.each(["knight", "archer", "mage"] as const)("is attacked by the %s with minions", (heroClass) => {
		const wave = [0, 40, 80].map((x, index) =>
			minion(100 + index, "blue", { x: TOWER.x - 250 + x, y: LANE_Y - 80 }),
		);
		const start = match(
			[{ id: BOT, heroClass, x: TOWER.x - range - 60, y: LANE_Y }],
			wave,
		);
		const hits: MatchEvent[] = [];
		watch(start, 7, (_, events) => {
			hits.push(
				...events.filter(
					(event) => event.type === "building-hit" && event.attackerId === BOT,
				),
			);
		});

		expect(hits.length).toBeGreaterThan(0);
	});

	it("is left again when the minions are gone", () => {
		const inside = { x: TOWER.x - 250, y: LANE_Y };
		const start = match([{ id: BOT, ...inside }]);

		expect(ask(start)).toMatchObject({ moveX: -1, buttons: { attack: false } });
		expect(distance(botOf(watch(start, 4)), TOWER)).toBeGreaterThan(range);
	});
});

describe("abilities", () => {
	type Case = [
		what: string,
		heroClass: HeroClass,
		key: "q" | "e",
		enemy: Partial<HeroState> & Point,
		bot?: Partial<HeroState>,
	];
	it.each<Case>([
		["charges at a Hero", "knight", "q", right(-150)],
		["guards when hurt", "knight", "e", right(60), { health: 300 }],
		["shoots a volley up close", "archer", "q", right(180)],
		["rolls away when it flees", "archer", "e", right(100), { health: 100 }],
		["throws a fireball", "mage", "q", right(250)],
		["freezes a Hero next to it", "mage", "e", right(100)],
	])("%s", (_, heroClass, key, enemy, bot) => {
		const with_ = (changes: Partial<HeroState>) =>
			ask(
				match([
					{ id: BOT, heroClass, ...MIDDLE, ...bot, ...changes },
					{ id: ENEMY, ...enemy },
				]),
			).buttons[key];

		expect(with_({})).toBe(true);
		// Never while it can't.
		expect(with_({ cooldowns: { q: 100, e: 100 } })).toBe(false);
	});

	it("aren't wasted when nobody is near", () => {
		for (const heroClass of ["knight", "archer", "mage"] as const) {
			const { buttons } = ask(match([{ id: BOT, heroClass, ...MIDDLE }]));
			expect(buttons).toEqual({ attack: false, q: false, e: false });
		}
	});
});

describe("the levels", () => {
	/** Asks about the same moment many times. */
	const sample = (difficulty: Difficulty) => {
		const rng = createRandom(1);
		const state = match([
			{ id: BOT, heroClass: "archer", ...MIDDLE },
			{ id: ENEMY, ...right(180) },
		]);
		const inputs = Array.from({ length: 5000 }, () =>
			bots.chooseInput(state, BOT, difficulty, rng),
		);
		const attacks = inputs.filter(({ buttons }) => buttons.attack);
		return {
			attacks: attacks.length,
			abilities: inputs.filter(({ buttons }) => buttons.q).length,
			error: Math.max(...attacks.map(({ aim }) => Math.abs(aim))),
			moves: new Set(inputs.map(({ moveX, moveY }) => `${moveX},${moveY}`)),
		};
	};

	it("differ in reaction time, aim and how readily they use abilities", () => {
		const pairs = [
			[sample("easy"), sample("medium")],
			[sample("medium"), sample("difficult")],
		] as const;

		for (const [easier, harder] of pairs) {
			expect(harder.attacks).toBeGreaterThan(easier.attacks * 2);
			expect(harder.abilities).toBeGreaterThan(easier.abilities * 2);
			expect(harder.error).toBeLessThan(easier.error);
			expect(harder.moves).toEqual(easier.moves);
		}
	});

	it.each(["knight", "archer", "mage"] as const)(
		"make a %s deal clearly less damage on Easy than on Medium",
		(heroClass) => {
			/** What someone who just stands there takes in a minute. */
			const damageOn = (difficulty: Difficulty) => {
				let sum = 0;
				watch(
					match([
						{ id: BOT, heroClass, ...MIDDLE },
						{ id: ENEMY, ...right(150), health: 1_000_000 },
					]),
					60,
					(_state, events) => {
						for (const event of events) {
							if (event.type === "hero-hit" && event.heroId === ENEMY) {
								sum += event.damage;
							}
						}
					},
					difficulty,
				);
				return sum;
			};
			const [easy, medium] = [damageOn("easy"), damageOn("medium")];

			expect(easy).toBeGreaterThan(0);
			expect(easy).toBeLessThan(medium * 0.75);
			expect(medium).toBeLessThan(damageOn("difficult"));
		},
	);
});

describe("a bot", () => {
	const state = match(
		[
			{ id: BOT, heroClass: "mage", ...MIDDLE },
			{ id: ENEMY, ...right(200) },
			{ id: OTHER, heroClass: "archer", ...right(330) },
		],
		[minion(100, "blue", right(30)), minion(101, "red", right(120))],
	);

	it("goes only by the state, which it leaves as it was", () => {
		const before = JSON.stringify(state);
		const input = ask(state);

		expect(JSON.stringify(state)).toBe(before);
		// Another one that knows nothing but a saved copy does the same.
		const saved = JSON.parse(before) as MatchState;
		expect(createBots(map).chooseInput(saved, BOT, "difficult", eager())).toEqual(
			input,
		);
	});

	it("doesn't use what a player can't see", () => {
		const secret: MatchState = {
			...state,
			random: 12345,
			heroes: state.heroes.map((hero) =>
				hero.id === BOT
					? hero
					: { ...hero, cooldowns: { q: 99, e: 99 }, gold: 999 },
			),
			minions: state.minions.map((other) => ({ ...other, cooldown: 20 })),
			buildings: state.buildings.map((building) => ({
				...building,
				cooldown: 20,
			})),
		};

		expect(ask(secret)).toEqual(ask(state));
	});

	it("does nothing while it is dead", () => {
		const dead = match([
			{ id: BOT, ...MIDDLE, health: 0, death: { elapsed: 0, duration: 90 } },
			{ id: ENEMY, ...right(50) },
		]);

		expect(ask(dead)).toMatchObject({
			moveX: 0,
			moveY: 0,
			buttons: { attack: false, q: false, e: false },
		});
	});
});
