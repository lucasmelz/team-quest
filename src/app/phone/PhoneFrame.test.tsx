import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type RoomSession,
	type RoomState,
	createRoomStore,
} from "../../online/session/room";
import { FIRST_BOT_ORDER } from "../../sim/seats";
import { showOn } from "../../test/phone";
import type { LoadOnlineGame, OpenOnlineGame, OpenRoom } from "../RoomRoute";
import { appRoutes } from "../routes";

const PHONE = { width: 844, height: 390, touch: true };
const UPRIGHT = { width: 390, height: 844, touch: true };
const COMPUTER = { width: 844, height: 390, touch: false };

const players = [
	{ id: 0, name: "Ana", seat: 0 },
	{ id: 1, name: "Bo", seat: 3 },
];
const LOBBY: RoomState = {
	phase: "lobby",
	players,
	playerId: 1,
	settings: { teamSize: 3, difficulty: "medium", botOrder: FIRST_BOT_ORDER },
	server: "reached",
};
const MATCH: RoomState = {
	phase: "match",
	players,
	playerId: 1,
	match: 1,
	bots: [1, 2, 4, 5],
	pause: null,
};

/** Opens the app at a path. Every Room has a Guest's session and no real game. */
const renderAt = async (path: string) => {
	const store = createRoomStore();
	const leave = vi.fn();
	const session: RoomSession = {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => null,
		control: vi.fn(),
		sit: vi.fn(),
		rename: vi.fn(),
		host: null,
		leave,
		suspend: vi.fn(),
	};
	const openRoom = vi.fn<OpenRoom>(async () => session);
	const closeGame = vi.fn();
	const openGame = vi.fn<OpenOnlineGame>((parent) => {
		parent.append(document.createElement("canvas"));
		return closeGame;
	});
	const loadOnlineGame = vi.fn<LoadOnlineGame>(async () => openGame);
	const router = createMemoryRouter(appRoutes({ loadOnlineGame, openRoom }), {
		initialEntries: [path],
	});
	render(<RouterProvider router={router} />);
	await act(async () => {});
	return {
		set: (state: RoomState) => act(async () => store.set(state)),
		router,
		leave,
		openRoom,
		openGame,
		closeGame,
	};
};

const turnTitle = () =>
	screen.queryByRole("heading", { name: "Turn your phone" });
const tap = (name: string, role: "button" | "link" = "button") =>
	act(async () => {
		fireEvent.click(screen.getByRole(role, { name }));
	});

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
});

describe("the start menu", () => {
	const isPhoneMenu = () => document.querySelector(".phone-start") !== null;

	it("has its own layout on a phone, with the same buttons", async () => {
		showOn(PHONE);
		const { router } = await renderAt("/");
		expect(isPhoneMenu()).toBe(true);
		expect(turnTitle()).toBeNull();
		const mute = screen.getByRole("button", { name: "Mute sounds" });
		expect(mute).toHaveAttribute("aria-pressed", "false");
		await tap("Mute sounds");
		expect(mute).toHaveAttribute("aria-pressed", "true");
		await tap("Mute sounds");
		await tap("Credits", "link");
		expect(router.state.location.pathname).toBe("/credits");
	});

	it.each([
		["a computer", { width: 1440, height: 900, touch: false }],
		["a small window on it", COMPUTER],
		["a narrow window on it", { ...UPRIGHT, touch: false }],
		["a tablet", { width: 820, height: 1180, touch: true }],
	])("stays as it is on %s", async (_, device) => {
		showOn(device);
		await renderAt("/");
		expect(isPhoneMenu()).toBe(false);
		expect(turnTitle()).toBeNull();
		expect(document.querySelector(".on-phone")).toBeNull();
	});
});

describe("an upright phone", () => {
	it("asks to be turned, over whatever is open", async () => {
		showOn(UPRIGHT);
		for (const path of ["/", "/credits", "/room/teamquest-1"]) {
			const { router } = await renderAt(path);
			expect(turnTitle()).toBeInTheDocument();
			// Neither taps nor screen readers reach what is beneath.
			expect(document.querySelector(".app")).toHaveAttribute("inert");
			showOn(PHONE);
			expect(turnTitle()).toBeNull();
			expect(document.querySelector(".app")).not.toHaveAttribute("inert");
			expect(router.state.location.pathname).toBe(path);
			showOn(UPRIGHT);
			cleanup();
		}
	});

	it("keeps the Room and the match", async () => {
		showOn(PHONE);
		const room = await renderAt("/room/teamquest-1");
		const turnBackAndForth = () => {
			for (const way of [UPRIGHT, PHONE, UPRIGHT, PHONE]) showOn(way);
		};
		await room.set(LOBBY);
		const main = screen.getByRole("main");
		turnBackAndForth();
		expect(screen.getByRole("main")).toBe(main);

		await room.set(MATCH);
		const canvas = document.querySelector("canvas");
		expect(canvas).not.toBeNull();
		turnBackAndForth();
		expect(document.querySelector("canvas")).toBe(canvas);

		expect(room.openRoom).toHaveBeenCalledOnce();
		expect(room.leave).not.toHaveBeenCalled();
		expect(room.openGame).toHaveBeenCalledOnce();
		expect(room.closeGame).not.toHaveBeenCalled();
	});
});

describe("full screen", () => {
	let current: Element | null = null;
	const request = vi.fn<(options?: FullscreenOptions) => Promise<void>>();
	const exit = vi.fn<() => Promise<void>>();
	const lock = vi.fn<(way: string) => Promise<void>>();
	/** What the browser has, which is nothing unless a test says so. */
	const give = () => {
		Object.assign(document.documentElement, { requestFullscreen: request });
		Object.assign(document, { exitFullscreen: exit });
		vi.stubGlobal("screen", { orientation: { lock } });
	};

	beforeEach(() => {
		current = null;
		Object.defineProperty(document, "fullscreenElement", {
			configurable: true,
			get: () => current,
		});
		request.mockReset().mockImplementation(async () => {
			current = document.documentElement;
		});
		exit.mockReset().mockImplementation(async () => {
			current = null;
		});
		lock.mockReset().mockResolvedValue();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		for (const [owner, name] of [
			[document, "fullscreenElement"],
			[document, "exitFullscreen"],
			[document.documentElement, "requestFullscreen"],
		] as const) {
			Reflect.deleteProperty(owner, name);
		}
	});

	it("starts with Play, sideways, and ends with the Room", async () => {
		give();
		showOn(PHONE);
		const { router } = await renderAt("/");
		await tap("Play");
		expect(router.state.location.pathname).toMatch(/^\/room\//);
		expect(request).toHaveBeenCalledOnce();
		expect(lock).toHaveBeenCalledExactlyOnceWith("landscape");
		expect(exit).not.toHaveBeenCalled();

		await tap("Leave", "link");
		expect(router.state.location.pathname).toBe("/");
		expect(exit).toHaveBeenCalledOnce();
		expect(current).toBeNull();
	});

	it("ends too when the player leaves before it has begun", async () => {
		give();
		let begin = () => {};
		request.mockImplementation(
			() =>
				new Promise((resolve) => {
					begin = () => {
						current = document.documentElement;
						resolve();
					};
				}),
		);
		showOn(PHONE);
		await renderAt("/");
		await tap("Play");
		await tap("Leave", "link");
		await act(async () => begin());
		expect(current).toBeNull();
		expect(lock).not.toHaveBeenCalled();
	});

	it("starts with a Guest's first tap on a button in the Room", async () => {
		give();
		showOn(PHONE);
		const { set } = await renderAt("/room/teamquest-1");
		await set(LOBBY);
		await act(async () => {
			fireEvent.click(screen.getByRole("main"));
		});
		expect(request).not.toHaveBeenCalled();

		// Sharing the link may take the whole tap for itself.
		request.mockRejectedValueOnce(new TypeError("no user gesture"));
		await tap("Mute sounds");
		await tap("Mute sounds");
		expect(request).toHaveBeenCalledTimes(2);
		expect(current).not.toBeNull();
		expect(lock).toHaveBeenCalledOnce();

		// Whoever ends it doesn't want it again.
		current = null;
		await tap("Mute sounds");
		await tap("Mute sounds");
		expect(request).toHaveBeenCalledTimes(2);
	});

	it("is nothing for a computer", async () => {
		give();
		showOn(COMPUTER);
		const { set } = await renderAt("/");
		await tap("Play");
		await set(LOBBY);
		await tap("Mute sounds");
		await tap("Mute sounds");
		expect(request).not.toHaveBeenCalled();
		expect(lock).not.toHaveBeenCalled();
	});

	const refuse = async () => {
		throw new DOMException("denied", "NotAllowedError");
	};
	const breakDown = () => {
		throw new TypeError("not a function");
	};
	it.each([
		["has neither", () => {}],
		["refuses both", () => (give(), request.mockImplementation(refuse))],
		["breaks down", () => (give(), request.mockImplementation(breakDown))],
		["refuses the lock", () => (give(), lock.mockImplementation(refuse))],
		["fails at the lock", () => (give(), lock.mockImplementation(breakDown))],
		["has no lock", () => (give(), vi.stubGlobal("screen", {}))],
		["can't end it", () => (give(), exit.mockImplementation(refuse))],
	])("is not needed: a browser that %s still plays", async (_, prepare) => {
		// Vitest itself fails the run for a rejection that nobody handles.
		const logged = vi.spyOn(console, "error");
		prepare();
		showOn(PHONE);
		const { router } = await renderAt("/");
		await tap("Play");
		expect(
			screen.getByRole("heading", { name: "Connecting…" }),
		).toBeInTheDocument();
		await tap("Leave", "link");
		expect(router.state.location.pathname).toBe("/");
		expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
		expect(logged).not.toHaveBeenCalled();
	});
});
