import { describe, expect, it } from "vitest";
import { createFakeClock } from "../../online/session/fakeClock";
import {
	createControls,
	decodeInputs,
	encodeInputs,
} from "../../online/session/inputs";
import { abilitiesOf, cooldownSteps } from "../../sim/abilities";
import { createSimulation } from "../../sim/simulation";
import type {
	AbilityKey,
	HeroClass,
	HeroInput,
	HeroState,
	MatchState,
} from "../../sim/state";
import { KEEPS_AIM } from "./KeptAim";
import { TouchInput } from "./TouchInput";
import { minion, testMap, testMatch } from "./testMatch";

const [LEFT, RIGHT, THIRD] = [11, 22, 33];
/** Where each thumb comes down. */
const STICK = { x: 100, y: 300 };
const BUTTON = { x: 650, y: 300 };
const [UP, DOWN] = [-Math.PI / 2, Math.PI / 2];

const map = testMap();
const { step } = createSimulation(map);
const ME = { x: 400, y: 400 };

const heroOf = ({ heroes }: MatchState) => {
	const [hero] = heroes;
	if (!hero) throw new Error("the Hero is gone");
	return hero;
};
const withHero = (state: MatchState, changes: Partial<HeroState>) => ({
	...state,
	heroes: state.heroes.map((hero, index) =>
		index === 0 ? { ...hero, ...changes } : hero,
	),
});

/** An enemy Hero is right above the player's. */
const play = (heroClass: HeroClass, away = 150) => {
	const touch = new TouchInput();
	touch.useMap(map);
	let state = testMatch(map, { ...ME, heroClass }, [
		{ x: ME.x, y: ME.y - away },
	]);
	const read = () => touch.read(heroOf(state), state);
	const aiming = () => touch.aiming(heroOf(state), state);
	// The buttons go by what was on the screen last.
	aiming();
	const button = (key: AbilityKey) => {
		const target = touch.abilities[key];
		return {
			down: () => target.down(RIGHT, BUTTON),
			drag: (x: number, y: number) =>
				target.move(RIGHT, { x: BUTTON.x + x, y: BUTTON.y + y }),
			up: () => target.up(RIGHT),
			cancel: () => target.cancel(RIGHT),
			tap: () => {
				target.down(RIGHT, BUTTON);
				target.up(RIGHT);
			},
		};
	};
	return {
		touch,
		read,
		aiming,
		q: button("q"),
		e: button("e"),
		walk: (x: number, y: number) => {
			touch.joystick.down(LEFT, STICK);
			touch.joystick.move(LEFT, { x: STICK.x + x, y: STICK.y + y });
		},
		get state() {
			return state;
		},
		show: (next: MatchState) => {
			state = next;
			aiming();
		},
		change: (changes: Partial<HeroState>) => {
			state = withHero(state, changes);
			aiming();
		},
		/** Plays on for so many steps, and gives the input of each. */
		run: (steps: number) =>
			Array.from({ length: steps }, () => {
				const input = read();
				state = step(state, { 0: input }).state;
				aiming();
				return input;
			}),
	};
};

/** How many of the inputs press a button. */
const presses = (inputs: readonly HeroInput[], key: AbilityKey) =>
	inputs.filter(({ buttons }) => buttons[key]).length;

const AIMED = [
	["knight", "charge"],
	["archer", "volley"],
	["mage", "fireball"],
] as const;
const INSTANT = [
	["knight", "guard"],
	["archer", "roll"],
	["mage", "frost"],
] as const;

describe.each(AIMED)("the %s's %s", (heroClass, ability) => {
	it("shows its marker while it is touched, and fires when the thumb lifts", () => {
		const { q, aiming, run, state } = play(heroClass);
		q.down();
		expect(aiming()).toMatchObject({
			target: { fighter: { id: state.heroes[1]?.id } },
			marker: { kind: ability, angle: UP, byHand: false },
		});
		expect(presses(run(10), "q")).toBe(0);
		q.up();
		const inputs = run(30);
		expect(inputs[0]).toMatchObject({ aim: UP, buttons: { q: true } });
		expect(presses(inputs, "q")).toBe(1);
		expect(aiming().marker).toBeNull();
	});

	it("fires once for a tap that is shorter than a step", () => {
		const { q, run } = play(heroClass);
		q.tap();
		// Longer than its cooldown.
		const inputs = run(cooldownSteps(ability) + 30);
		expect(inputs[0]).toMatchObject({ aim: UP, buttons: { q: true } });
		expect(presses(inputs, "q")).toBe(1);
	});

	it("goes where the thumb was dragged, while the other one walks", () => {
		const { q, walk, aiming, run } = play(heroClass);
		walk(40, 0);
		run(1);
		q.down();
		q.drag(0, 40);
		expect(aiming()).toEqual({
			target: null,
			marker: { kind: ability, angle: DOWN, byHand: true },
		});
		expect(run(1)[0]).toMatchObject({ moveX: 1, aim: 0 });
		q.up();
		const inputs = run(KEEPS_AIM + 2);
		expect(inputs[0]?.buttons.q).toBe(true);
		expect(inputs.map(({ aim }) => aim)).toEqual([
			...Array.from({ length: 1 + KEEPS_AIM }, () => DOWN),
			0,
		]);
		expect(inputs.every(({ moveX }) => moveX === 1)).toBe(true);
	});

	it("keeps the aim of a flick that is shorter than a step", () => {
		const { q, run } = play(heroClass);
		q.down();
		q.drag(-40, 0);
		q.up();
		expect(run(1)[0]).toMatchObject({ aim: Math.PI, buttons: { q: true } });
	});

	it("goes where the Hero faces if nobody is in range", () => {
		const { q, walk, aiming, run } = play(heroClass, 370);
		walk(-40, 0);
		run(1);
		q.down();
		expect(aiming()).toEqual({
			target: null,
			marker: { kind: ability, angle: Math.PI, byHand: false },
		});
		q.up();
		expect(run(1)[0]).toMatchObject({ aim: Math.PI, buttons: { q: true } });
	});

	it("does nothing after a way back to the ×", () => {
		const game = play(heroClass);
		const { q, aiming, run } = game;
		q.down();
		q.drag(0, 40);
		q.drag(0, 21);
		expect(aiming()).toEqual({ target: null, marker: null });
		q.up();
		expect(presses(run(20), "q")).toBe(0);
		expect(heroOf(game.state).cooldowns.q).toBe(0);
	});

	it.each([
		["a lost touch", ({ q }) => q.cancel()],
		["the menu, a turn or another page", ({ touch }) => touch.letGo()],
		[
			"death",
			(game) => {
				game.change({ health: 0, death: { elapsed: 0, duration: 5 } });
				game.read();
				game.change({ health: 400, death: null });
			},
		],
		[
			"a stun",
			(game) => {
				game.change({ effects: [{ kind: "stun", remaining: 3 }] });
				game.read();
				game.change({ effects: [] });
			},
		],
	] satisfies [string, (game: ReturnType<typeof play>) => void][])(
		"does nothing after %s",
		(_, interrupt) => {
			const game = play(heroClass);
			const { q, run } = game;
			q.down();
			q.drag(0, 40);
			run(1);
			interrupt(game);
			expect(game.aiming().marker).toBeNull();
			// The same thumb goes on, and lifts.
			q.drag(0, 60);
			expect(game.aiming().marker).toBeNull();
			q.up();
			expect(presses(run(20), "q")).toBe(0);
			expect(heroOf(game.state).cooldowns.q).toBe(0);
			// The next touch works again.
			q.tap();
			expect(presses(run(20), "q")).toBe(1);
		},
	);
});

describe.each(INSTANT)("the %s's %s", (heroClass, ability) => {
	it("fires as soon as it is touched, once for each touch", () => {
		const { e, run, aiming } = play(heroClass);
		e.down();
		// No aim, however far the thumb goes.
		e.drag(0, 60);
		expect(aiming().marker).toBeNull();
		const inputs = run(cooldownSteps(ability) + 30);
		expect(inputs[0]?.buttons.e).toBe(true);
		expect(presses(inputs, "e")).toBe(1);
		e.up();
		expect(presses(run(5), "e")).toBe(0);
		e.down();
		expect(presses(run(5), "e")).toBe(1);
	});

	it("fires once for a tap that is shorter than a step, also a lost one", () => {
		for (const end of ["up", "cancel"] as const) {
			const { e, run } = play(heroClass);
			e.down();
			e[end]();
			expect(presses(run(20), "e")).toBe(1);
		}
	});

	it("does nothing if everything is let go of before a step", () => {
		const { touch, e, run } = play(heroClass);
		e.down();
		touch.letGo();
		expect(presses(run(20), "e")).toBe(0);
	});
});

describe("Charge", () => {
	it("aims at the nearest Hero, never at a minion", () => {
		const game = play("knight");
		const near = minion(9, { x: ME.x + 50, y: ME.y });
		game.show({ ...game.state, minions: [near] });
		// Attack takes the minion.
		expect(game.aiming().target?.fighter.id).toBe(9);
		game.q.down();
		expect(game.aiming().target?.fighter.id).toBe(1);
		game.q.up();
		expect(game.read()).toMatchObject({ aim: UP, buttons: { q: true } });
	});
});

describe("Roll", () => {
	const dashOf = (state: MatchState) => heroOf(state).dash?.angle;

	it("goes where the joystick points, even while Attack aims elsewhere", () => {
		const game = play("archer");
		game.walk(-40, 0);
		game.touch.attack.down(THIRD, BUTTON);
		game.run(1);
		game.e.down();
		game.run(1);
		expect(dashOf(game.state)).toBeCloseTo(Math.PI);
	});

	it("goes where the Hero faces if it stands", () => {
		const game = play("archer");
		game.walk(0, 40);
		game.run(1);
		game.touch.joystick.up(LEFT);
		game.run(1);
		game.e.down();
		game.run(1);
		expect(dashOf(game.state)).toBeCloseTo(DOWN);
	});

	it("never turns a Volley", () => {
		const game = play("archer");
		game.q.down();
		game.q.drag(40, 0);
		game.q.up();
		game.touch.abilities.e.down(THIRD, BUTTON);
		const inputs = game.run(3);
		expect(inputs[0]).toMatchObject({ aim: 0, buttons: { q: true, e: true } });
		expect(inputs[2]?.aim).toBe(0);
	});
});

describe("Frost", () => {
	it("shows its circle where it happened, for half a second", () => {
		const game = play("mage", 1000);
		game.walk(40, 0);
		game.run(10);
		const { x, y } = heroOf(game.state);
		game.e.down();
		game.run(1);
		const circle = { kind: "frost", at: { x, y } };
		expect(game.aiming().marker).toEqual(circle);
		game.run(10);
		expect(game.aiming().marker).toEqual(circle);
		game.run(5);
		expect(game.aiming().marker).toBeNull();
	});
});

describe("an ability that can't be used", () => {
	it.each([
		["is cooling down", { cooldowns: { q: 40, e: 40 } }],
		["belongs to a stunned Hero", { effects: [{ kind: "stun", remaining: 9 }] }],
		["belongs to a dead Hero", { death: { elapsed: 0, duration: 99 } }],
	] satisfies [string, Partial<HeroState>][])(
		"ignores a touch while it %s, also after that",
		(_, changes) => {
			for (const heroClass of ["knight", "archer", "mage"] as const) {
				const game = play(heroClass);
				const { touch, q, e, run, aiming, change } = game;
				change(changes);
				q.down();
				q.drag(0, 40);
				touch.abilities.e.down(THIRD, BUTTON);
				expect(touch.abilities.q.view.get()).toBeNull();
				expect(touch.abilities.e.view.get()).toBeNull();
				expect(aiming().marker).toBeNull();
				run(1);
				change({ cooldowns: { q: 0, e: 0 }, effects: [], death: null });
				q.up();
				e.up();
				const inputs = run(5);
				expect(presses(inputs, "q") + presses(inputs, "e")).toBe(0);
			}
		},
	);

	it("leaves the joystick and Attack alone", () => {
		const { touch, walk, q, change, read } = play("mage");
		walk(40, 0);
		touch.attack.down(THIRD, BUTTON);
		q.down();
		read();
		change({ effects: [{ kind: "stun", remaining: 9 }] });
		expect(read()).toMatchObject({ moveX: 1, buttons: { attack: true } });
		change({ effects: [] });
		expect(read()).toMatchObject({
			moveX: 1,
			buttons: { attack: true, q: false },
		});
	});
});

describe("while Attack is held", () => {
	it("an ability has its own aim, and Attack has its own again after it", () => {
		const { touch, q, walk, run } = play("mage");
		walk(40, 0);
		// By hand to the left.
		touch.attack.down(THIRD, BUTTON);
		touch.attack.move(THIRD, { x: BUTTON.x - 60, y: BUTTON.y });
		expect(run(2)[1]?.aim).toBe(Math.PI);
		q.down();
		q.drag(0, 40);
		// Only the thumb aims with it until it fires.
		expect(run(2)[1]?.aim).toBe(Math.PI);
		q.up();
		const inputs = run(KEEPS_AIM + 2);
		expect(inputs.every(({ buttons }) => buttons.attack)).toBe(true);
		expect(inputs.map(({ aim }) => aim)).toEqual([
			...Array.from({ length: 1 + KEEPS_AIM }, () => DOWN),
			Math.PI,
		]);
	});

	it("a tap on Attack right after an ability still keeps its aim", () => {
		const { touch, q, walk, run } = play("mage");
		walk(40, 0);
		q.down();
		q.drag(0, 40);
		q.up();
		run(KEEPS_AIM);
		touch.attack.down(THIRD, BUTTON);
		touch.attack.up(THIRD);
		// One more for the ability. Then Attack's is left, at the enemy above.
		const aims = run(KEEPS_AIM + 2).map(({ aim }) => aim);
		expect(aims[0]).toBe(DOWN);
		for (const aim of aims.slice(1, -1)) expect(aim).toBeLessThan(-1);
		expect(aims.at(-1)).toBe(0);
	});
});

/** What a Host makes of a Guest's inputs if it has to skip some of them. */
describe("a Host that skips the input that fired", () => {
	/** Of the ones that wait, so that a burst makes the Host skip the others. */
	const MOST_WAITING = 2;

	const send = (game: ReturnType<typeof play>, skipped: number) => {
		const inputs = Array.from({ length: skipped + MOST_WAITING }, () =>
			game.read(),
		);
		const clock = createFakeClock();
		const controls = createControls(clock, 1000, MOST_WAITING);
		// As they arrive: in one message, with every number rounded.
		const message = encodeInputs(
			inputs.map((input, index) => ({ number: index + 1, input })),
		);
		controls.hear(decodeInputs(message) ?? []);
		return { inputs, controls };
	};

	describe.each(AIMED)("for the %s's %s", (heroClass) => {
		it.each([1, 3, KEEPS_AIM])("keeps the direction after %i", (skipped) => {
			for (const holdsAttack of [false, true]) {
				const game = play(heroClass);
				game.walk(40, 0);
				if (holdsAttack) {
					game.touch.attack.down(THIRD, BUTTON);
					game.touch.attack.move(THIRD, { x: BUTTON.x - 60, y: BUTTON.y });
				}
				game.read();
				game.q.down();
				game.q.drag(0, 40);
				game.q.up();
				const { inputs, controls } = send(game, skipped);
				expect(inputs[0]?.buttons.q).toBe(true);
				expect(presses(inputs, "q")).toBe(1);

				const taken = controls.take();
				// It is not the one that fired, but has its press.
				expect(controls.applied).toBe(skipped + 1);
				expect(taken?.buttons.q).toBe(true);
				expect(taken?.aim).toBeCloseTo(DOWN, 3);
				if (!taken) throw new Error("the Host has no input");
				const [me] = step(game.state, { 0: taken }).state.heroes;
				expect(me?.dash?.angle ?? me?.attack?.aim).toBeCloseTo(DOWN, 3);
				expect(me?.cooldowns.q).toBe(
					cooldownSteps(abilitiesOf[heroClass].q),
				);
				expect(controls.take()?.buttons.q).toBe(false);
			}
		});
	});

	it("rolls where the Hero faced, also if Attack aims elsewhere right after", () => {
		const game = play("archer");
		game.walk(0, 40);
		game.run(1);
		game.touch.joystick.up(LEFT);
		game.run(1);
		game.e.down();
		const first = game.read();
		game.touch.attack.down(THIRD, BUTTON);
		const second = game.read();
		const controls = createControls(createFakeClock(), 1000, 1);
		controls.hear([
			{ number: 1, input: first },
			{ number: 2, input: second },
		]);
		const taken = controls.take();
		expect(taken).toMatchObject({ aim: DOWN, buttons: { attack: true, e: true } });
	});
});
