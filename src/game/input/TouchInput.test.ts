import { describe, expect, it, vi } from "vitest";
import { createFakeClock } from "../../online/session/fakeClock";
import { createControls } from "../../online/session/inputs";
import { balance } from "../../sim/balance";
import { createSimulation } from "../../sim/simulation";
import type { HeroInput, MatchState } from "../../sim/state";
import { DragButton } from "./DragButton";
import { KEEPS_AIM } from "./KeptAim";
import { TouchInput } from "./TouchInput";
import { minion, testMap, testMatch } from "./testMatch";

const LEFT = 11;
const RIGHT = 22;
/** Where each thumb comes down. */
const STICK = { x: 100, y: 300 };
const BUTTON = { x: 750, y: 325 };
const [UP, DOWN] = [-Math.PI / 2, Math.PI / 2];

const map = testMap();
const ME = { x: 400, y: 400, heroClass: "archer" } as const;
const alone = testMatch(map, ME);
/** An enemy right above the player's Hero. */
const fight = testMatch(map, ME, [{ x: ME.x, y: ME.y - 200 }]);

const heroOf = ({ heroes }: MatchState) => {
	const [hero] = heroes;
	if (!hero) throw new Error("the Hero is gone");
	return hero;
};

const play = (state: MatchState = alone) => {
	const touch = new TouchInput();
	touch.useMap(map);
	const { joystick, attack } = touch;
	return {
		touch,
		read: (now = state) => touch.read(heroOf(now), now),
		aiming: () => touch.aiming(heroOf(state), state),
		walk: (x: number, y: number) =>
			joystick.move(LEFT, { x: STICK.x + x, y: STICK.y + y }),
		drag: (x: number, y: number) =>
			attack.move(RIGHT, { x: BUTTON.x + x, y: BUTTON.y + y }),
	};
};

const moves = ({ moveX, moveY }: HeroInput) => [moveX, moveY];

describe("the joystick", () => {
	it("ignores the first 10 px", () => {
		const { touch, read, walk } = play();
		touch.joystick.down(LEFT, STICK);
		expect(moves(read())).toEqual([0, 0]);
		walk(9, 0);
		expect(moves(read())).toEqual([0, 0]);
		walk(10, 0);
		expect(moves(read())).toEqual([1, 0]);
		walk(3, 0);
		expect(moves(read())).toEqual([0, 0]);
	});

	it("knows 8 directions, however far the thumb goes", () => {
		const { touch, read, walk } = play();
		touch.joystick.down(LEFT, STICK);
		for (const [x, y, ...direction] of [
			[30, 5, 1, 0],
			[30, 20, 1, 1],
			[-4, 500, 0, 1],
			[-20, 20, -1, 1],
			[-300, 0, -1, 0],
			[-15, -20, -1, -1],
			[5, -20, 0, -1],
			[70, -70, 1, -1],
		] as const) {
			walk(x, y);
			expect(moves(read())).toEqual(direction);
			expect(read().aim).toBeCloseTo(
				Math.atan2(direction[1] ?? 0, direction[0] ?? 0),
			);
		}
	});

	it("shows where the thumb came down, until it lifts", () => {
		const { touch, walk } = play();
		const { view } = touch.joystick;
		expect(view.get().centre).toBeNull();
		touch.joystick.down(LEFT, STICK);
		walk(40, 0);
		expect(view.get()).toEqual({ centre: STICK, moveX: 1, moveY: 0 });
		touch.joystick.up(LEFT);
		expect(view.get().centre).toBeNull();
	});

	it("follows only the thumb that came first", () => {
		const { touch, read, walk } = play();
		touch.joystick.down(LEFT, STICK);
		walk(40, 0);
		touch.joystick.down(33, { x: 200, y: 200 });
		touch.joystick.move(33, { x: 100, y: 200 });
		touch.joystick.up(33);
		expect(moves(read())).toEqual([1, 0]);
		touch.joystick.up(LEFT);
		expect(moves(read())).toEqual([0, 0]);
	});

	it("leaves the Hero facing where it walked", () => {
		const { touch, read, walk } = play();
		expect(read().aim).toBe(heroOf(alone).aim);
		touch.joystick.down(LEFT, STICK);
		walk(0, -40);
		read();
		touch.joystick.up(LEFT);
		expect(read()).toMatchObject({ moveX: 0, moveY: 0, aim: UP });
	});
});

describe("Attack", () => {
	it("goes on for as long as it is held", () => {
		const { touch, read } = play();
		expect(read().buttons.attack).toBe(false);
		touch.attack.down(RIGHT, BUTTON);
		for (let i = 0; i < 40; i++) expect(read().buttons.attack).toBe(true);
		touch.attack.up(RIGHT);
		expect(read().buttons).toEqual({ attack: false, q: false, e: false });
	});

	it("counts once if it is shorter than a step", () => {
		const { touch, read } = play();
		touch.attack.down(RIGHT, BUTTON);
		touch.attack.up(RIGHT);
		expect(read().buttons.attack).toBe(true);
		expect(read().buttons.attack).toBe(false);
	});

	it("keeps the aim of a flick that is shorter than a step", () => {
		const { touch, read, drag } = play(fight);
		touch.attack.down(RIGHT, BUTTON);
		drag(0, 40);
		touch.attack.up(RIGHT);
		expect(read()).toMatchObject({ aim: DOWN, buttons: { attack: true } });
	});

	it("aims at the nearest enemy, wherever the Hero walks", () => {
		const { touch, read, walk } = play(fight);
		touch.joystick.down(LEFT, STICK);
		walk(40, 0);
		expect(read().aim).toBe(0);
		touch.attack.down(RIGHT, BUTTON);
		expect(read()).toMatchObject({ moveX: 1, aim: UP });

		const near = minion(9, { x: ME.x, y: ME.y + 50 });
		expect(read({ ...fight, minions: [near] }).aim).toBeCloseTo(DOWN);
	});

	it("goes where the Hero faces if nobody is in range", () => {
		const { touch, read, walk } = play();
		touch.joystick.down(LEFT, STICK);
		walk(-40, 0);
		touch.attack.down(RIGHT, BUTTON);
		expect(read().aim).toBeCloseTo(Math.PI);
		touch.joystick.up(LEFT);
		expect(read().aim).toBeCloseTo(Math.PI);
	});

	it("aims by hand after 16 px, and by itself back in the middle", () => {
		const { touch, read, drag, aiming } = play(fight);
		touch.attack.down(RIGHT, BUTTON);
		drag(16, 0);
		expect(read().aim).toBe(UP);
		expect(aiming()).toMatchObject({ target: { angle: UP }, marker: null });
		drag(17, 0);
		expect(read().aim).toBe(0);
		expect(aiming()).toEqual({
			target: null,
			marker: { kind: "attack", angle: 0 },
		});
		drag(0, 90);
		expect(read().aim).toBe(DOWN);
		drag(0, 22);
		expect(read().aim).toBe(DOWN);
		drag(0, 21);
		expect(read()).toMatchObject({ aim: UP, buttons: { attack: true } });
		expect(aiming()).toMatchObject({ target: { angle: UP }, marker: null });
		drag(-22, 0);
		expect(read().aim).toBeCloseTo(Math.PI);
	});

	it("keeps its aim for a moment after the thumb is gone", () => {
		const { touch, read, walk } = play(fight);
		touch.joystick.down(LEFT, STICK);
		walk(40, 0);
		touch.attack.down(RIGHT, BUTTON);
		touch.attack.up(RIGHT);
		for (let i = 0; i <= KEEPS_AIM; i++) expect(read().aim).toBe(UP);
		expect(read().aim).toBe(0);
	});

	it("leaves a Hero who stands facing what it attacked", () => {
		const { touch, read } = play(fight);
		touch.attack.down(RIGHT, BUTTON);
		read();
		touch.attack.up(RIGHT);
		for (let i = 0; i < 20; i++) expect(read().aim).toBe(UP);
	});

	it("hits an enemy from the first tap", () => {
		const { touch, read } = play();
		const { step } = createSimulation(map);
		touch.attack.down(RIGHT, BUTTON);
		touch.attack.up(RIGHT);
		let state = fight;
		for (let i = 0; i < 45; i++) state = step(state, { 0: read(state) }).state;
		expect(heroOf(state).damage).toBe(balance.archer.damage);
	});
});

describe("both thumbs", () => {
	it("never stop each other", () => {
		const { touch, read, walk, drag } = play();
		touch.joystick.down(LEFT, STICK);
		touch.attack.down(RIGHT, BUTTON);
		walk(40, 40);
		drag(-40, 0);
		expect(read()).toMatchObject({ moveX: 1, moveY: 1, aim: Math.PI });
		touch.attack.up(RIGHT);
		expect(read()).toMatchObject({ moveX: 1, buttons: { attack: false } });
		touch.attack.down(RIGHT, BUTTON);
		touch.joystick.up(LEFT);
		expect(read()).toMatchObject({ moveX: 0, buttons: { attack: true } });
	});

	it("each lose only their own touch", () => {
		const { touch, read, walk } = play();
		touch.joystick.down(LEFT, STICK);
		touch.attack.down(RIGHT, BUTTON);
		walk(40, 0);
		touch.attack.cancel(RIGHT);
		read();
		expect(read()).toMatchObject({ moveX: 1, buttons: { attack: false } });
		touch.attack.down(RIGHT, BUTTON);
		touch.joystick.cancel(LEFT);
		expect(read()).toMatchObject({ moveX: 0, buttons: { attack: true } });
	});
});

describe("letting go", () => {
	const hold = () => {
		const game = play();
		game.touch.joystick.down(LEFT, STICK);
		game.touch.attack.down(RIGHT, BUTTON);
		game.walk(40, 0);
		game.drag(0, 40);
		game.read();
		return game;
	};

	it("ends every touch, until the thumbs come down again", () => {
		const { touch, read, walk, drag } = hold();
		touch.letGo();
		walk(-40, 0);
		drag(0, 50);
		expect(read()).toMatchObject({ moveX: 0, buttons: { attack: false } });
		expect(touch.attack.view.get()).toBeNull();
		touch.joystick.down(LEFT, STICK);
		walk(-40, 0);
		expect(read().moveX).toBe(-1);
	});

	it("comes with death, but not with a stun", () => {
		const { read, walk, touch, aiming } = hold();
		const changed = (changes: Partial<ReturnType<typeof heroOf>>) => ({
			...alone,
			heroes: [{ ...heroOf(alone), ...changes }],
		});
		const stunned = changed({ effects: [{ kind: "stun", remaining: 9 }] });
		expect(read(stunned)).toMatchObject({ moveX: 1, buttons: { attack: true } });

		const dead = changed({ health: 0, death: { elapsed: 0, duration: 150 } });
		expect(read(dead)).toMatchObject({ moveX: 0, buttons: { attack: false } });
		expect(touch.aiming(heroOf(dead), dead)).toEqual({
			target: null,
			marker: null,
		});
		// A thumb that comes down before the Hero is back works right away.
		touch.joystick.down(LEFT, STICK);
		walk(0, 40);
		read(dead);
		expect(moves(read())).toEqual([0, 1]);
		expect(aiming().marker).toBeNull();
	});
});

describe("a button to drag from", () => {
	const create = () => {
		const handlers = { down: vi.fn(), up: vi.fn(), cancel: vi.fn() };
		return { handlers, button: new DragButton(handlers) };
	};

	it("says how each touch ended, once", () => {
		const { handlers, button } = create();
		button.down(RIGHT, BUTTON);
		expect(handlers.down).toHaveBeenCalledOnce();
		button.move(RIGHT, { x: BUTTON.x + 30, y: BUTTON.y });
		button.up(RIGHT);
		expect(handlers.up).toHaveBeenCalledWith({ stage: "out", x: 30, y: 0 });
		button.cancel(RIGHT);
		button.letGo();
		expect(handlers.cancel).not.toHaveBeenCalled();

		button.down(RIGHT, BUTTON);
		button.cancel(LEFT);
		expect(handlers.cancel).not.toHaveBeenCalled();
		button.cancel(RIGHT);
		button.up(RIGHT);
		expect(handlers.cancel).toHaveBeenCalledOnce();
		expect(handlers.up).toHaveBeenCalledOnce();
	});

	it("is back after any drag that returns", () => {
		for (const far of [18, 60]) {
			const { handlers, button } = create();
			button.down(RIGHT, BUTTON);
			button.move(RIGHT, { x: BUTTON.x, y: BUTTON.y - far });
			expect(button.view.get()?.stage).toBe("out");
			button.move(RIGHT, { x: BUTTON.x, y: BUTTON.y - 5 });
			expect(button.view.get()?.stage).toBe("back");
			button.up(RIGHT);
			expect(handlers.up).toHaveBeenCalledWith({ stage: "back", x: 0, y: -5 });
		}
	});
});

it("buys with one input each", () => {
	const { touch, read } = play();
	touch.buy("boots");
	touch.buy("weapon");
	expect([read().buy, read().buy, read().buy]).toEqual([
		"boots",
		"weapon",
		undefined,
	]);
});

it("counts as playing, so that no bot takes over", () => {
	const { touch, read, walk } = play();
	const clock = createFakeClock();
	const controls = createControls(clock, 1000, 10);
	let number = 0;
	const send = () => controls.hear([{ number: ++number, input: read() }]);
	touch.joystick.down(LEFT, STICK);
	walk(40, 0);
	clock.advance(40_000);
	send();
	expect(controls.idleFor()).toBe(0);
	touch.joystick.up(LEFT);
	touch.attack.down(RIGHT, BUTTON);
	clock.advance(40_000);
	send();
	expect(controls.idleFor()).toBe(0);
});
