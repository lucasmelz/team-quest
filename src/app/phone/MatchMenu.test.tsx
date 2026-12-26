import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMuted, setMuted } from "../../game/sound/mute";
import {
	type Player,
	type RoomSession,
	type RoomState,
	createRoomStore,
} from "../../online/session/room";
import { FIRST_BOT_ORDER } from "../../sim/seats";
import { showOn } from "../../test/phone";
import type { LoadGame } from "../PracticeRoute";
import type { LoadOnlineGame, OpenOnlineGame } from "../RoomRoute";
import { appRoutes } from "../routes";
import { LOADING_DELAY } from "../useLoading";

const HOST: Player = { id: 0, name: "Ana", seat: 0 };
const GUEST: Player = { id: 1, name: "Bo", seat: 3 };
const ALONE = [HOST];
const BOTH = [HOST, GUEST];

type InMatch = RoomState & { phase: "match" };

beforeEach(() => showOn({ width: 667, height: 331, touch: true }));

afterEach(() => {
	vi.useRealTimers();
	setMuted(false);
	localStorage.clear();
});

const ended: Parameters<Parameters<OpenOnlineGame>[1]["onEnded"]>[0] = {
	result: { end: "time", winner: "red", decidedBy: "kills" },
	heroes: [],
	playerId: 0,
};

/** Opens a Room with a match, as its Host or as the Guest. */
const openMatch = async (
	who: "host" | "guest",
	players: readonly Player[] = BOTH,
	loadOnlineGame?: LoadOnlineGame,
) => {
	const store = createRoomStore();
	const leave = vi.fn();
	const setPaused = vi.fn();
	const session = {
		getState: store.getState,
		subscribe: store.subscribe,
		leave,
		suspend: vi.fn(),
		host: who === "host" ? { setPaused, endMatch: vi.fn() } : null,
	} as unknown as RoomSession;
	const openGame = vi.fn<OpenOnlineGame>(() => () => {});
	const router = createMemoryRouter(
		appRoutes({
			loadOnlineGame: loadOnlineGame ?? (async () => openGame),
			openRoom: async () => session,
		}),
		{ initialEntries: ["/", "/room/teamquest-1"] },
	);
	const { container } = render(<RouterProvider router={router} />);
	await act(async () => {});
	const set = (changes: Partial<InMatch> = {}) =>
		act(async () =>
			store.set({
				phase: "match",
				players,
				playerId: who === "host" ? 0 : 1,
				match: 1,
				bots: [],
				pause: null,
				...changes,
			}),
		);
	await set();
	return { container, store, set, setPaused, leave, router, openGame };
};

/** Also one of the controls while a panel covers them. */
const button = (name: string) =>
	screen.getByRole("button", { name, hidden: name === "Attack" });
const tap = (element: Element) =>
	act(async () => {
		fireEvent.click(element);
	});
const menu = () => screen.queryByRole("dialog", { name: "Menu" });
const question = () => screen.queryByRole("alertdialog");
const openMenu = () => tap(button("Menu"));
/** What the menu, or another panel, has to tap on. */
const choices = (panel = menu()) => {
	if (!panel) throw new Error("the panel isn't there");
	return [...panel.querySelectorAll("button, a")].map(
		(each) => each.getAttribute("aria-label") ?? each.textContent,
	);
};
const inMenu = (name: string) => {
	const panel = menu();
	if (!panel) throw new Error("the menu isn't open");
	return within(panel).getByText(name);
};

/** Walks with one thumb, and aims by hand with the other. */
const holdBoth = () => {
	const zone = document.querySelector(".joystick-zone");
	if (!zone) throw new Error("there are no controls");
	const at = (pointerId: number, clientX: number) => ({
		pointerId,
		button: 0,
		clientX,
		clientY: 250,
	});
	fireEvent.pointerDown(zone, at(1, 100));
	fireEvent.pointerMove(zone, at(1, 140));
	fireEvent.pointerDown(button("Attack"), at(2, 600));
	fireEvent.pointerMove(button("Attack"), at(2, 540));
};
/** What the player sees of the two. */
const held = () => ({
	walks: document.querySelector(".joystick.held") !== null,
	aims: !button("Attack").classList.contains("ready"),
});
const BOTH_HELD = { walks: true, aims: true };
const LET_GO = { walks: false, aims: false };

describe("the menu of a match on a phone", () => {
	it("lets a Host who is alone pause, and go on", async () => {
		const { set, setPaused } = await openMatch("host", ALONE);
		expect(menu()).toBeNull();
		await openMenu();
		expect(choices()).toEqual(["Close", "Mute sounds", "Pause", "Leave"]);
		// The match goes on behind it.
		expect(setPaused).not.toHaveBeenCalled();
		await tap(inMenu("Pause"));
		expect(setPaused).toHaveBeenCalledExactlyOnceWith(true);
		expect(menu()).toBeNull();

		await set({ pause: "by-choice" });
		const paused = screen.getByRole("dialog", { name: "Paused" });
		expect(paused).toHaveFocus();
		expect(choices(paused)).toEqual(["Go on", "Leave"]);
		expect(paused).not.toHaveTextContent(/press|key|esc\b/i);
		await tap(button("Go on"));
		expect(setPaused).toHaveBeenLastCalledWith(false);
		await set();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("has no Pause any more once someone else is in the Room", async () => {
		const { set } = await openMatch("host", ALONE);
		await openMenu();
		for (const others of [
			{ players: BOTH },
			// They have no Hero yet, so they are no player of the match.
			{ isSomeoneChoosing: true },
		]) {
			await set();
			expect(choices()).toContain("Pause");
			await set(others);
			expect(choices()).toEqual(["Close", "Mute sounds", "Leave"]);
		}
	});

	it("has no Pause for a Guest, who leaves without a question", async () => {
		const { leave, router } = await openMatch("guest");
		await openMenu();
		expect(choices()).toEqual(["Close", "Mute sounds", "Leave"]);
		await tap(inMenu("Leave"));
		expect(question()).toBeNull();
		expect(leave).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe("/");
	});

	it("asks a Host before they leave", async () => {
		const { leave } = await openMatch("host");
		await openMenu();
		await tap(inMenu("Leave"));
		expect(menu()).toBeNull();
		expect(question()).toHaveAccessibleName("Leave the Room?");
		expect(question()).toHaveAccessibleDescription(
			"You are the Host, so the Room ends for everyone, and nobody can go on with it.",
		);
		expect(question()).toHaveFocus();
		await tap(button("Stay"));
		expect(question()).toBeNull();
		expect(leave).not.toHaveBeenCalled();

		await openMenu();
		await tap(inMenu("Leave"));
		await tap(button("End it for everyone"));
		expect(leave).toHaveBeenCalledOnce();
	});

	it("mutes and closes in every way", async () => {
		await openMatch("guest");
		await openMenu();
		await tap(button("Mute sounds"));
		expect(isMuted()).toBe(true);
		expect(button("Mute sounds")).toHaveAttribute("aria-pressed", "true");
		await tap(button("Close"));
		expect(menu()).toBeNull();

		await openMenu();
		await tap(document.querySelector(".match-menu")!);
		expect(menu()).toBeNull();
		await openMenu();
		fireEvent.keyDown(menu()!, { key: "Escape" });
		expect(menu()).toBeNull();
	});

	it("opens while another thumb is down, which makes no click", async () => {
		await openMatch("guest");
		const end = { changedTouches: [{ identifier: 2, clientX: 0, clientY: 0 }] };
		await act(async () => {
			// It is false for an event that was prevented: no second click.
			expect(fireEvent.touchEnd(button("Menu"), end)).toBe(false);
		});
		expect(menu()).toBeInTheDocument();
		// A finger that has slid off means nothing.
		const away = { changedTouches: [{ identifier: 2, clientX: 99, clientY: 99 }] };
		await act(async () => {
			fireEvent.touchEnd(button("Close"), away);
		});
		expect(menu()).toBeInTheDocument();
	});

	it("is also there while the match loads, and after its end", async () => {
		vi.useFakeTimers();
		const { container, openGame } = await openMatch("host", ALONE);
		await act(() => vi.advanceTimersByTimeAsync(LOADING_DELAY));
		expect(screen.getByRole("progressbar")).toBeInTheDocument();
		await openMenu();
		expect(choices()).toContain("Leave");
		await tap(button("Close"));

		act(() => {
			openGame.mock.calls[0]?.[1].onReady();
			openGame.mock.calls[0]?.[1].onEnded(ended);
		});
		expect(screen.getByRole("dialog", { name: "Red wins!" })).toBeVisible();
		await openMenu();
		// Nothing is left to pause.
		expect(choices()).toEqual(["Close", "Mute sounds", "Leave"]);
		// The buttons of a computer are nowhere.
		expect(container.querySelector(".match-controls")).toBeNull();
	});

	it("lets the player leave when the game doesn't load", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const { leave } = await openMatch("guest", BOTH, () =>
			Promise.reject(new Error("offline")),
		);
		expect(screen.getByRole("alert")).toHaveTextContent(/could not load/);
		await openMenu();
		await tap(inMenu("Leave"));
		expect(leave).toHaveBeenCalledOnce();
	});
});

describe("every touch is let go of", () => {
	it("when the menu opens", async () => {
		await openMatch("guest");
		holdBoth();
		expect(held()).toEqual(BOTH_HELD);
		await openMenu();
		expect(held()).toEqual(LET_GO);
		expect(document.querySelector(".match-overlay")).toHaveAttribute("inert");
		await tap(button("Close"));
		expect(document.querySelector(".match-overlay")).not.toHaveAttribute("inert");
	});

	it("when the Host is asked about leaving, such as after the back gesture", async () => {
		const { router } = await openMatch("host");
		holdBoth();
		expect(held()).toEqual(BOTH_HELD);
		await act(() => router.navigate(-1));
		expect(question()).toBeInTheDocument();
		expect(held()).toEqual(LET_GO);
		expect(document.querySelector(".match-overlay")).toHaveAttribute("inert");
		// A tap next to it is a "no".
		await tap(document.querySelector(".phone-message")!);
		expect(question()).toBeNull();
		expect(router.state.location.pathname).toBe("/room/teamquest-1");
	});
});

describe("a lost connection on a phone", () => {
	it.each([
		["guest", "host-away", "Host reconnecting…", /The match is paused\. The Room/],
		["host", "host-away", "Reconnecting…", /^You lost the connection/],
		["guest", "players-away", "Get ready…", /^The match goes on in a moment/],
	] as const)("tells a %s why: %s", async (who, pause, title, text) => {
		const { set } = await openMatch(who);
		await set({ pause });
		const panel = screen.getByRole("dialog", { name: title });
		expect(panel).toHaveAccessibleDescription(text);
		expect(within(panel).getByRole("alert")).toHaveTextContent(title);
		expect(choices(panel)).toEqual(["Leave"]);
		await tap(document.querySelector(".phone-message")!);
		expect(panel).toBeInTheDocument();
		await set();
		expect(panel).not.toBeInTheDocument();
	});

	it("looks the same in the lobby", async () => {
		const { store, leave } = await openMatch("guest");
		await act(async () =>
			store.set({
				phase: "lobby",
				players: BOTH,
				playerId: 1,
				settings: {
					teamSize: 3,
					difficulty: "medium",
					botOrder: FIRST_BOT_ORDER,
				},
				server: "reached",
			}),
		);
		await act(async () => store.set({ phase: "reconnecting" }));
		const panel = screen.getByRole("dialog", { name: "Host reconnecting…" });
		expect(panel).toHaveAccessibleDescription(
			"The Room ends if they aren't back within 30 seconds.",
		);
		await tap(within(panel).getByRole("link", { name: "Leave" }));
		expect(leave).toHaveBeenCalledOnce();
	});
});

describe("practice on a phone", () => {
	it("has the menu, without Pause", async () => {
		const loadGame: LoadGame = async () => () => ({
			restart: vi.fn(),
			destroy: vi.fn(),
		});
		const router = createMemoryRouter(
			appRoutes({ loadGame, loadOnlineGame: vi.fn(), openRoom: vi.fn() }),
			{ initialEntries: ["/practice"] },
		);
		render(<RouterProvider router={router} />);
		await act(async () => {});
		await openMenu();
		expect(choices()).toEqual(["Close", "Mute sounds", "Leave"]);
		expect(document.querySelector(".match-overlay")).toHaveAttribute("inert");
		await tap(inMenu("Leave"));
		expect(router.state.location.pathname).toBe("/");
	});
});
