import { act, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PhoneLink } from "../../game/phoneLink";
import { createPhoneLink } from "../../game/phoneLink";
import { testMap, testMatch } from "../../game/input/testMatch";
import type { LaneMap, TiledMap } from "../../sim/tiledMap";
import { showOn } from "../../test/phone";
import type { LoadGame, OpenGame } from "../PracticeRoute";
import { appRoutes } from "../routes";
import { MatchOverlay } from "./MatchOverlay";

const LANDSCAPE = { width: 844, height: 390, touch: true };
const LEFT = { pointerId: 11, button: 0 };
const RIGHT = { pointerId: 22, button: 0 };

beforeEach(() => showOn(LANDSCAPE));

const zone = () => {
	const element = document.querySelector(".joystick-zone");
	if (!element) throw new Error("there is no joystick");
	return element;
};
const attack = () => screen.getByRole("button", { name: "Attack" });

const map = testMap();
const state = testMatch(map, { x: 400, y: 400, heroClass: "mage" });
const [hero] = state.heroes;
if (!hero) throw new Error("the Hero is gone");
const tiled: TiledMap = {
	width: 60,
	height: 60,
	tilewidth: 32,
	tilesets: [],
	layers: [],
};
const frame = { state, hero, isCovered: false, map: map as LaneMap, tiled };

/** What the player does now, as the match would hear it. */
const read = ({ touch }: PhoneLink) => touch.read(hero, state);

const renderOverlay = () => {
	const link = createPhoneLink();
	const show = (isBlocked: boolean) => (
		<MatchOverlay link={link} isBlocked={isBlocked} />
	);
	const { rerender, unmount } = render(show(false));
	return { link, unmount, block: () => rerender(show(true)) };
};

/** Walks to the right with one thumb, and attacks with the other. */
const holdBoth = () => {
	fireEvent.pointerDown(zone(), { ...LEFT, clientX: 100, clientY: 300 });
	fireEvent.pointerMove(zone(), { ...LEFT, clientX: 140, clientY: 300 });
	fireEvent.pointerDown(attack(), { ...RIGHT, clientX: 750, clientY: 325 });
};
const HELD = { moveX: 1, buttons: { attack: true } };
const LET_GO = { moveX: 0, buttons: { attack: false } };

describe("the controls of a phone", () => {
	it("follow two thumbs", () => {
		const { link } = renderOverlay();
		holdBoth();
		expect(read(link)).toMatchObject(HELD);
		fireEvent.pointerUp(attack(), RIGHT);
		expect(read(link)).toMatchObject({ moveX: 1, buttons: { attack: false } });
		fireEvent.pointerCancel(zone(), LEFT);
		expect(read(link)).toMatchObject(LET_GO);
	});

	it("show the weapon of the Hero, and the thumb that aims by hand", () => {
		const { link } = renderOverlay();
		expect(attack().querySelector("img")).toBeNull();
		act(() => link.frame.set(frame));
		const weapons = () =>
			[...attack().querySelectorAll("img")].map((img) => img.getAttribute("src"));
		expect(weapons()).toEqual(["assets/ui/gear/weapon-staff.png"]);
		expect(attack()).toHaveClass("ready");

		fireEvent.pointerDown(attack(), { ...RIGHT, clientX: 750, clientY: 325 });
		expect(attack()).toHaveClass("pressed");
		expect(document.querySelector(".aim-ring")).toBeNull();
		fireEvent.pointerMove(attack(), { ...RIGHT, clientX: 750, clientY: 225 });
		const thumb = document.querySelector<HTMLElement>(".aim-ring .aim-thumb");
		expect(thumb?.style.transform).toBe("translate(0px, -46px)");
		fireEvent.pointerMove(attack(), { ...RIGHT, clientX: 750, clientY: 320 });
		expect(document.querySelector(".aim-ring.back")).toBeInTheDocument();
		fireEvent.pointerUp(attack(), RIGHT);
		expect(attack()).toHaveClass("ready");
	});

	it("have the abilities of the Hero's class, in all their states", () => {
		const { link } = renderOverlay();
		const show = (changes: Partial<typeof hero>) =>
			act(() => link.frame.set({ ...frame, hero: { ...hero, ...changes } }));
		// The match asks for both before every frame.
		const draw = (changes: Partial<typeof hero> = {}) => {
			link.touch.aiming({ ...hero, ...changes }, state);
			show(changes);
		};
		draw();
		const fireball = screen.getByRole("button", { name: "Fireball" });
		const frost = screen.getByRole("button", { name: "Frost" });
		expect(fireball).toHaveClass("ready");
		expect(fireball.querySelector("img")).toHaveAttribute(
			"src",
			"assets/ui/ability/fireball.png",
		);

		fireEvent.pointerDown(fireball, { ...RIGHT, clientX: 650, clientY: 310 });
		expect(fireball).toHaveClass("pressed");
		fireEvent.pointerMove(fireball, { ...RIGHT, clientX: 650, clientY: 210 });
		expect(fireball).toHaveClass("away");
		expect(fireball).toHaveTextContent("Back to × to cancel");
		fireEvent.pointerMove(fireball, { ...RIGHT, clientX: 650, clientY: 305 });
		expect(fireball).toHaveTextContent("Let go to cancel");
		fireEvent.pointerUp(fireball, RIGHT);
		expect(read(link).buttons).toMatchObject({ q: false });

		// It never opens a ring, because it doesn't wait for one.
		fireEvent.pointerDown(frost, { ...RIGHT, clientX: 720, clientY: 230 });
		fireEvent.pointerMove(frost, { ...RIGHT, clientX: 720, clientY: 130 });
		expect(frost).toHaveClass("pressed");
		expect(read(link).buttons).toMatchObject({ e: true });
		fireEvent.pointerUp(frost, RIGHT);

		draw({ cooldowns: { q: 0, e: 181 } });
		expect(frost).toHaveClass("cooling");
		expect(frost).toHaveTextContent("7");
		const shade = frost.querySelector<HTMLElement>(".cooldown-shade");
		expect(shade?.style.height).toBe("50%");
		draw({ cooldowns: { q: 0, e: 90 } });
		expect(frost).toHaveTextContent("3");
		expect(shade?.style.height).toBe("25%");
		fireEvent.pointerDown(frost, { ...RIGHT, clientX: 720, clientY: 230 });
		expect(link.touch.abilities.e.view.get()).toBeNull();
		fireEvent.pointerUp(frost, RIGHT);
		expect(fireball).toHaveClass("ready");
	});

	it("are crossed out while the Hero is stunned or dead", () => {
		const { link } = renderOverlay();
		const buttons = () =>
			["Attack", "Fireball", "Frost"].map((name) =>
				screen.getByRole("button", { name }),
			);
		for (const changes of [
			{ effects: [{ kind: "stun", remaining: 9 }] },
			{ death: { elapsed: 0, duration: 99 } },
		] satisfies Partial<typeof hero>[]) {
			act(() => link.frame.set({ ...frame, hero: { ...hero, ...changes } }));
			for (const button of buttons()) {
				expect(button).toHaveClass("off");
				expect(button.querySelector(".cross-line")).toBeInTheDocument();
			}
			act(() => link.frame.set(frame));
			for (const button of buttons()) {
				expect(button).toHaveClass("ready");
				expect(button.querySelector(".cross-line")).toBeNull();
			}
		}
	});

	it("take the ring of Attack away for as long as a stun", () => {
		const { link } = renderOverlay();
		act(() => link.frame.set(frame));
		fireEvent.pointerDown(attack(), { ...RIGHT, clientX: 750, clientY: 325 });
		fireEvent.pointerMove(attack(), { ...RIGHT, clientX: 750, clientY: 225 });
		const ring = () => document.querySelector(".aim-ring");
		expect(ring()).toBeInTheDocument();
		const stunned = { ...hero, effects: [{ kind: "stun", remaining: 9 }] } as const;
		act(() => link.frame.set({ ...frame, hero: stunned }));
		expect(ring()).toBeNull();
		act(() => link.frame.set(frame));
		expect(ring()).toBeInTheDocument();
	});

	it("let go when the player can't mean it any more", () => {
		for (const interrupt of [
			() => showOn({ width: 390, height: 844, touch: true }),
			() => fireEvent.blur(window),
			() => fireEvent(document, new Event("visibilitychange")),
			() => fireEvent(window, new Event("pagehide")),
		]) {
			showOn(LANDSCAPE);
			const { link, unmount } = renderOverlay();
			holdBoth();
			expect(read(link)).toMatchObject(HELD);
			interrupt();
			expect(read(link)).toMatchObject(LET_GO);
			// The same thumbs do nothing until they come down again.
			fireEvent.pointerMove(zone(), { ...LEFT, clientX: 200, clientY: 300 });
			expect(read(link)).toMatchObject(LET_GO);
			unmount();
		}
	});

	it("let go when something covers the match, and when they go away", () => {
		const { link, block, unmount } = renderOverlay();
		holdBoth();
		expect(read(link)).toMatchObject(HELD);
		block();
		expect(read(link)).toMatchObject(LET_GO);
		holdBoth();
		expect(read(link)).toMatchObject(HELD);
		unmount();
		expect(read(link)).toMatchObject(LET_GO);
	});

	it("keep the browser from opening a menu or zooming", () => {
		const { unmount } = renderOverlay();
		// It is false for an event that was prevented.
		expect(fireEvent.contextMenu(document.body)).toBe(false);
		expect(fireEvent.touchStart(zone())).toBe(false);
		expect(fireEvent.touchStart(attack())).toBe(false);
		unmount();
		expect(fireEvent.contextMenu(document.body)).toBe(true);
	});
});

describe("practice", () => {
	const openPractice = async (path: string) => {
		const openGame = vi.fn<OpenGame>(() => ({
			restart: vi.fn(),
			destroy: vi.fn(),
		}));
		const loadGame: LoadGame = async () => openGame;
		const router = createMemoryRouter(appRoutes({
			loadGame,
			loadOnlineGame: vi.fn(),
			openRoom: vi.fn(),
		}), {
			initialEntries: [path],
		});
		render(<RouterProvider router={router} />);
		await act(async () => {});
		return openGame.mock.calls[0]?.[1];
	};

	it("is played by touch on a phone, with the class from the address", async () => {
		const options = await openPractice("/practice?class=mage");
		expect(options?.phone).toBeDefined();
		expect(options?.getHeroClass()).toBe("mage");
		expect(attack()).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Mage" })).toBeNull();
	});

	it("has no controls on a computer, and still its panel", async () => {
		showOn({ width: 844, height: 390, touch: false });
		const options = await openPractice("/practice?class=nobody");
		expect(options?.phone).toBeUndefined();
		expect(options?.getHeroClass()).toBe("archer");
		expect(screen.queryByRole("button", { name: "Attack" })).toBeNull();
		expect(screen.getByRole("button", { name: "Mage" })).toBeInTheDocument();
	});
});
