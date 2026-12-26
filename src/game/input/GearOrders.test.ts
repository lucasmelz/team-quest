import { describe, expect, it, vi } from "vitest";
import { nextPrice } from "../../sim/gear";
import type { HeroState } from "../../sim/state";
import { ANSWER_WITHIN, GearOrders } from "./GearOrders";
import { TapButton } from "./TapButton";
import { testMap, testMatch } from "./testMatch";

const map = testMap();
const { base } = map.teams.blue;

const heroWith = (change: Partial<HeroState>): HeroState => {
	const [hero] = testMatch(map, { x: 32, y: 32, heroClass: "knight" }).heroes;
	if (!hero) throw new Error("the Hero is gone");
	return { ...hero, ...change };
};
const first = nextPrice(heroWith({}), "boots") ?? 0;
const second =
	nextPrice(heroWith({ gear: { weapon: 0, armour: 0, boots: 1 } }), "boots") ?? 0;

const createOrders = () => {
	const clock = { now: 0 };
	return { clock, orders: new GearOrders(() => clock.now) };
};

describe("an order for gear", () => {
	it("waits until the match shows the next tier", () => {
		const { orders } = createOrders();
		const hero = heroWith({ gold: first });
		expect(orders.isWaiting(hero, "boots")).toBe(false);
		expect(orders.order(hero, "boots", base)).toBeNull();
		expect(orders.isWaiting(hero, "boots")).toBe(true);
		expect(orders.isWaiting(hero, "weapon")).toBe(false);
		const bought = { ...hero, gear: { ...hero.gear, boots: 1 as const } };
		expect(orders.isWaiting(bought, "boots")).toBe(false);
	});

	it("can be given again if nothing comes of it", () => {
		const { clock, orders } = createOrders();
		const hero = heroWith({ gold: first });
		orders.order(hero, "boots", base);
		clock.now = ANSWER_WITHIN - 1;
		expect(orders.isWaiting(hero, "boots")).toBe(true);
		clock.now = ANSWER_WITHIN;
		expect(orders.isWaiting(hero, "boots")).toBe(false);
	});

	it("leaves less gold for the others, before the match shows that", () => {
		const { clock, orders } = createOrders();
		const hero = heroWith({ gold: first * 2 - 30 });
		expect(orders.order(hero, "boots", base)).toBeNull();
		expect(orders.order(hero, "weapon", base)).toEqual({
			what: "You need 30 more gold",
			more: "for the next weapon",
		});
		clock.now = ANSWER_WITHIN;
		expect(orders.order(hero, "weapon", base)).toBeNull();
	});

	it("says why it can't be given, and then doesn't wait", () => {
		const { orders } = createOrders();
		const poor = heroWith({
			gold: first,
			gear: { weapon: 0, armour: 0, boots: 1 },
		});
		expect(orders.order(poor, "boots", base)).toEqual({
			what: `You need ${second - first} more gold`,
			more: "for the next boots",
		});
		expect(orders.isWaiting(poor, "boots")).toBe(false);
		const best = heroWith({ gear: { weapon: 3, armour: 3, boots: 3 } });
		expect(orders.order(best, "armour", base)).toEqual({
			what: "You have the best armour",
		});
	});
});

describe("a button to tap", () => {
	const create = (canPress = true) => {
		const onTap = vi.fn();
		const button = new TapButton({
			contains: ({ x }) => x < 100,
			canPress: () => canPress,
			onTap,
		});
		return { button, onTap };
	};

	it("does something once, when the finger lifts", () => {
		const { button, onTap } = create();
		button.down(1);
		expect(button.isPressed.get()).toBe(true);
		expect(onTap).not.toHaveBeenCalled();
		button.up(1);
		button.cancel(1);
		expect(onTap).toHaveBeenCalledOnce();
		expect(button.isPressed.get()).toBe(false);
	});

	it("does nothing for a finger that has slid off, unless it comes back", () => {
		const { button, onTap } = create();
		button.down(1);
		button.move(1, { x: 150, y: 0 });
		expect(button.isPressed.get()).toBe(false);
		button.up(1);
		expect(onTap).not.toHaveBeenCalled();
		button.down(2);
		button.move(2, { x: 150, y: 0 });
		button.move(2, { x: 50, y: 0 });
		button.up(2);
		expect(onTap).toHaveBeenCalledOnce();
	});

	it("does nothing after a lost touch, for a second finger, or too early", () => {
		const { button, onTap } = create();
		button.down(1);
		button.cancel(1);
		button.up(1);
		button.down(2);
		button.letGo();
		button.up(2);
		button.down(3);
		button.down(4);
		button.up(4);
		button.letGo();
		const early = create(false);
		early.button.down(1);
		early.button.up(1);
		expect(onTap).not.toHaveBeenCalled();
		expect(early.onTap).not.toHaveBeenCalled();
	});
});
