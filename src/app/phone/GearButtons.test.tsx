import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testMap, testMatch } from "../../game/input/testMatch";
import { type MatchFrame, createPhoneLink } from "../../game/phoneLink";
import type { Gear, HeroState } from "../../sim/state";
import type { LaneMap } from "../../sim/tiledMap";
import { showOn } from "../../test/phone";
import { SEEN_AFTER } from "./GearButtons";
import { MatchOverlay } from "./MatchOverlay";

const LANDSCAPE = { width: 844, height: 390, touch: true };

beforeEach(() => {
	vi.useFakeTimers();
	showOn(LANDSCAPE);
});
afterEach(() => vi.useRealTimers());

const map = testMap() as LaneMap;
const tiled = { width: 60, height: 60, tilewidth: 32, tilesets: [], layers: [] };
const start = testMatch(map, { x: 32, y: 32, heroClass: "knight" });
const NOTHING: Gear = { weapon: 0, armour: 0, boots: 0 };

const frameOf = (change: Partial<HeroState>): MatchFrame => {
	const [first] = start.heroes;
	if (!first) throw new Error("the Hero is gone");
	const hero = { ...first, ...change };
	return { state: { ...start, heroes: [hero] }, hero, isCovered: false, map, tiled };
};

const openShop = (change: Partial<HeroState> = {}) => {
	const link = createPhoneLink();
	const overlay = (isBlocked: boolean) => (
		<MatchOverlay link={link} isBlocked={isBlocked} />
	);
	const { rerender, unmount } = render(overlay(false));
	const show = (next: Partial<HeroState>) =>
		act(() => link.frame.set(frameOf(next)));
	const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
	show(change);
	wait(SEEN_AFTER);
	/** What the match would hear next, if anything was bought. */
	const bought = () => {
		const { hero, state } = frameOf(change);
		return link.touch.read(hero, state).buy;
	};
	return { show, wait, bought, unmount, block: () => rerender(overlay(true)) };
};

const FINGER = { pointerId: 7, button: 0, clientX: 0, clientY: 0 };
const button = (name: RegExp) => screen.getByRole("button", { name });
const down = (name: RegExp) => {
	const found = button(name);
	fireEvent.pointerDown(found, FINGER);
	return () => fireEvent.pointerUp(found, FINGER);
};
const tap = (name: RegExp) => down(name)();
const shop = () => screen.queryByRole("group", { name: "Gear" });
const message = () => screen.getByRole("status");

describe("the gear buttons", () => {
	it("show the price, what is missing, or that nothing is left", () => {
		openShop({ gold: 310, gear: { weapon: 0, armour: 3, boots: 1 } });
		const weapon = button(/^Buy the next weapon for 250 gold$/);
		expect(weapon).toHaveTextContent(/^Weapon250$/);
		expect(weapon).toHaveClass("can-buy");
		expect(weapon.querySelectorAll(".has")).toHaveLength(0);
		const boots = button(/^Next boots, 190 gold short$/);
		expect(boots).toHaveTextContent(/^Boots190 short$/);
		expect(boots).not.toHaveClass("can-buy");
		expect(boots.querySelectorAll(".has")).toHaveLength(1);
		const armour = button(/^Best armour$/);
		expect(armour).toHaveTextContent(/^ArmourBest$/);
		expect(armour).not.toHaveClass("can-buy");
		expect(armour.querySelectorAll(".has")).toHaveLength(3);
	});

	it("are only there in the base, and for the living", () => {
		const { show } = openShop({});
		expect(shop()).toBeInTheDocument();
		show({ x: 400, y: 400 });
		expect(shop()).toBeNull();
		show({ death: { elapsed: 0, duration: 90 } });
		expect(shop()).toBeNull();
		show({});
		expect(shop()).toBeInTheDocument();
	});

	it("buy one tier for one tap", () => {
		const { bought } = openShop({ gold: 310 });
		const lift = down(/weapon/);
		expect(bought()).toBeUndefined();
		lift();
		expect(bought()).toBe("weapon");
		expect(bought()).toBeUndefined();
	});

	it("don't buy again before the player has seen the next tier", () => {
		const { show, wait, bought } = openShop({ gold: 2000 });
		tap(/weapon/);
		tap(/weapon/);
		expect(bought()).toBe("weapon");
		expect(bought()).toBeUndefined();
		expect(button(/weapon/)).toHaveClass("pressed");
		// The Host's answer comes while the second tap is still going on.
		wait(200);
		const lift = down(/weapon/);
		show({ gold: 1750, gear: { ...NOTHING, weapon: 1 } });
		lift();
		tap(/weapon for 500/);
		expect(bought()).toBeUndefined();
		wait(SEEN_AFTER);
		tap(/weapon for 500/);
		expect(bought()).toBe("weapon");
	});

	it("say why nothing was bought", () => {
		const { show, bought } = openShop({ gold: 310, gear: { ...NOTHING, boots: 1 } });
		tap(/boots/);
		expect(message()).toHaveTextContent(
			/^You need 190 more goldfor the next boots$/,
		);
		// It is old news once something was bought, or the Hero has left.
		tap(/weapon/);
		expect(message()).toBeEmptyDOMElement();
		tap(/boots/);
		expect(message()).not.toBeEmptyDOMElement();
		show({ x: 400, y: 400 });
		expect(message()).toBeEmptyDOMElement();
		expect(bought()).toBe("weapon");
		expect(bought()).toBeUndefined();
	});

	it("buy nothing if something ends the touch", () => {
		for (const interrupt of [
			({ show }: ReturnType<typeof openShop>) => show({ gold: 310, x: 400 }),
			({ show }: ReturnType<typeof openShop>) =>
				show({ gold: 310, death: { elapsed: 0, duration: 90 } }),
			({ block }: ReturnType<typeof openShop>) => block(),
			() => showOn({ width: 390, height: 844, touch: true }),
			() => fireEvent(window, new Event("pagehide")),
			() => fireEvent.pointerCancel(button(/weapon/), FINGER),
			() =>
				fireEvent.pointerMove(button(/weapon/), { ...FINGER, clientX: 300 }),
		]) {
			showOn(LANDSCAPE);
			const opened = openShop({ gold: 310 });
			const lift = down(/weapon/);
			interrupt(opened);
			lift();
			expect(opened.bought()).toBeUndefined();
			opened.unmount();
		}
	});
});
