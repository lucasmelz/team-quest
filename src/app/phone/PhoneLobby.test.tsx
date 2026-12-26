import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadName } from "../../online/profile";
import {
	type Player,
	type RoomSession,
	type RoomState,
	type Settings,
	createRoomStore,
} from "../../online/session/room";
import { FIRST_BOT_ORDER } from "../../sim/seats";
import { showOn } from "../../test/phone";
import { appRoutes } from "../routes";

const HOST: Player = { id: 0, name: "Ana", seat: 0 };
/** Plays the Red Knight, and has no name yet. */
const GUEST: Player = { id: 1, name: "", seat: 3 };
const BOTH = [HOST, GUEST];

const PHONE = { width: 844, height: 390, touch: true };

const lobby = (
	playerId: number,
	players: readonly Player[] = BOTH,
	settings: Partial<Settings> = {},
	changes: Partial<RoomState & { phase: "lobby" }> = {},
): RoomState => ({
	phase: "lobby",
	players,
	playerId,
	settings: {
		teamSize: 3,
		difficulty: "medium",
		botOrder: FIRST_BOT_ORDER,
		...settings,
	},
	server: "reached",
	...changes,
});

/** Opens a Room with a stand-in for its session. */
const renderRoom = async (isHost: boolean, state: RoomState) => {
	const store = createRoomStore();
	const host = {
		setTeamSize: vi.fn(),
		setDifficulty: vi.fn(),
		swapBot: vi.fn(),
		remove: vi.fn(),
		start: vi.fn(),
		endMatch: vi.fn(),
		setPaused: vi.fn(),
	};
	const sit = vi.fn();
	const rename = vi.fn();
	const session: RoomSession = {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => null,
		control: vi.fn(),
		sit,
		rename,
		host: isHost ? host : null,
		leave: vi.fn(),
		suspend: vi.fn(),
	};
	const router = createMemoryRouter(
		appRoutes({
			openRoom: async () => session,
			loadOnlineGame: async () => () => () => {},
		}),
		{ initialEntries: ["/room/teamquest-1"] },
	);
	render(<RouterProvider router={router} />);
	const set = (next: RoomState) => act(async () => store.set(next));
	await set(state);
	return { set, host, sit, rename, router };
};

const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** The text on the plates of a team, from the Knight to the Mage. */
const platesOf = (team: string) =>
	within(screen.getByRole("region", { name: `${team} team` }))
		.getAllByRole("listitem")
		.map((each) => each.textContent);

beforeEach(() => showOn(PHONE));
afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
});

describe("the lobby on a phone", () => {
	it("has a Take button on every Hero that can be taken, and on no other", async () => {
		const { set, sit } = await renderRoom(true, lobby(0));
		expect(platesOf("Blue")).toEqual([
			"KnightYou",
			"ArcherBotTake",
			"MageBotTake",
		]);
		expect(platesOf("Red")).toEqual([
			"KnightPlayer 2",
			"ArcherBotTake",
			"MageBotTake",
		]);
		fireEvent.click(button("Play as Red Mage: Bot"));
		expect(sit).toHaveBeenCalledExactlyOnceWith(5);

		await set(lobby(0, BOTH, { teamSize: 2 }));
		expect(platesOf("Blue")).toEqual([
			"KnightYou",
			"ArcherBotTake",
			"MageLeft outTake",
		]);

		await set(lobby(0, BOTH, { teamSize: 1 }));
		expect(platesOf("Blue")).toEqual([
			"KnightYou",
			"ArcherLeft outTake",
			"MageLeft outTake",
		]);
		expect(platesOf("Red")).toEqual([
			"KnightPlayer 2",
			"ArcherTeam full",
			"MageTeam full",
		]);
		expect(button("Red Mage: Team full")).toBeDisabled();
	});

	it("lets the Host change the size and the level in a panel", async () => {
		const { set, host } = await renderRoom(true, lobby(0));
		expect(screen.queryByRole("group", { name: "Team size" })).toBeNull();
		fireEvent.click(button("Match settings: 3v3 · Medium bots"));
		const panel = screen.getByRole("dialog", { name: "Match settings" });
		expect(panel).toHaveFocus();
		expect(panel).toHaveTextContent(/Bots play the Heroes that nobody picks\.$/);

		fireEvent.click(button("1v1"));
		expect(host.setTeamSize).toHaveBeenCalledExactlyOnceWith(1);
		fireEvent.click(button("Difficult"));
		expect(host.setDifficulty).toHaveBeenCalledExactlyOnceWith("difficult");

		// It stays open, and follows what the Host has picked.
		await set(lobby(0, BOTH, { teamSize: 1, difficulty: "difficult" }));
		expect(button("1v1")).toHaveAttribute("aria-pressed", "true");
		expect(button("Difficult")).toHaveAttribute("aria-pressed", "true");
		fireEvent.click(button("Close"));
		expect(screen.queryByRole("dialog")).toBeNull();

		fireEvent.click(button("Start"));
		expect(host.start).toHaveBeenCalledOnce();
	});

	it("says why a size is too small", async () => {
		const players = [HOST, { ...GUEST, seat: 1 }];
		await renderRoom(true, lobby(0, players));
		fireEvent.click(button(/^Match settings/));
		expect(button("1v1")).toBeDisabled();
		expect(button("2v2")).toBeEnabled();
		expect(
			screen.getByText("1v1 is too small: Blue has 2 people."),
		).toBeInTheDocument();
	});

	it("lets only the Host remove a player and swap a bot's class", async () => {
		const { host } = await renderRoom(true, lobby(0, BOTH, { teamSize: 2 }));
		fireEvent.click(button("Remove Player 2"));
		expect(host.remove).toHaveBeenCalledExactlyOnceWith(1);
		fireEvent.click(button("Swap the bot's Red Archer for the Mage"));
		expect(host.swapBot).toHaveBeenCalledExactlyOnceWith(4);
	});

	it("shows a Guest the settings as text", async () => {
		await renderRoom(false, lobby(1, BOTH, { teamSize: 2, difficulty: "easy" }));
		expect(screen.getByText("2v2, bots on Easy")).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent(
			"Waiting for the Host to start the match.",
		);
		for (const name of [/^Match settings/, /^Remove/, /^Swap/, "Start"])
			expect(screen.queryByRole("button", { name })).toBeNull();
	});

	it("takes a name, also when the keyboard makes the page lower", async () => {
		const { set, rename } = await renderRoom(false, lobby(1));
		const opener = button("Change your name: Player 2");
		opener.focus();
		fireEvent.click(opener);
		const field = screen.getByLabelText<HTMLInputElement>("Your name:");
		expect(field).toHaveFocus();
		fireEvent.change(field, { target: { value: "Bo " } });
		expect(rename).toHaveBeenCalledExactlyOnceWith("Bo ");
		expect(loadName()).toBe("Bo ");

		showOn({ ...PHONE, keyboard: 230 });
		await set(lobby(1, [HOST, { ...GUEST, name: "Bo" }]));
		expect(screen.getByLabelText("Your name:")).toBe(field);
		expect(field).toHaveFocus();
		expect(field.value).toBe("Bo ");

		fireEvent.click(button("Done"));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(button("Change your name: Bo")).toHaveFocus();
	});

	it("closes a panel with Escape, or a tap next to it", async () => {
		await renderRoom(true, lobby(0));
		const open = () => {
			fireEvent.click(button("Invite"));
			return screen.getByRole("dialog", { name: "Invite friends" });
		};
		fireEvent.keyDown(open(), { key: "Escape" });
		expect(screen.queryByRole("dialog")).toBeNull();

		const panel = open();
		fireEvent.click(panel);
		expect(panel).toBeInTheDocument();
		if (panel.parentElement) fireEvent.click(panel.parentElement);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("shows only the icon of Leave where there is little room", async () => {
		await renderRoom(true, lobby(0));
		const leave = screen.getByRole("link", { name: "Leave" });
		expect(leave).toHaveTextContent("Leave");
		showOn({ ...PHONE, width: 667, height: 331 });
		expect(leave).toHaveTextContent("");
	});
});

/** Gives the browser something that it doesn't have in these tests. */
const give = (name: "share" | "wakeLock", value: unknown) =>
	Object.defineProperty(navigator, name, { value, configurable: true });
const takeBack = () => {
	for (const name of ["share", "wakeLock"]) Reflect.deleteProperty(navigator, name);
};

describe("inviting friends on a phone", () => {
	afterEach(takeBack);

	const openPanel = async (state = lobby(0, [HOST])) => {
		const room = await renderRoom(true, state);
		fireEvent.click(button("Invite"));
		return room;
	};
	const tap = (name: string) =>
		act(async () => {
			fireEvent.click(button(name));
		});
	const linkField = () => screen.queryByLabelText("Link to this Room");
	const refuse = (name: string) =>
		vi.fn(async () => {
			throw new DOMException("No", name);
		});

	it("shares the link with the phone's own menu", async () => {
		const share = vi.fn(async () => {});
		give("share", share);
		await openPanel();
		await tap("Share link");
		expect(share).toHaveBeenCalledExactlyOnceWith({
			title: "Team Quest",
			url: expect.stringMatching(/\/room\/teamquest-1$/),
		});
		expect(button("Share link")).toHaveClass("gold");
		expect(button("Copy link")).not.toHaveClass("gold");
		expect(linkField()).toBeNull();
	});

	it("takes a menu closed without sending for no error", async () => {
		const onError = vi.spyOn(console, "error").mockReturnValue();
		give("share", refuse("AbortError"));
		await openPanel();
		await tap("Share link");
		expect(button("Share link")).toBeEnabled();
		expect(onError).not.toHaveBeenCalled();
	});

	it("goes on with Copy link when the menu doesn't work", async () => {
		const onError = vi.spyOn(console, "error").mockReturnValue();
		give("share", refuse("NotAllowedError"));
		await openPanel();
		await tap("Share link");
		expect(onError).toHaveBeenCalledOnce();
		expect(screen.queryByRole("button", { name: "Share link" })).toBeNull();
		expect(button("Copy link")).toHaveClass("gold");
	});

	it("copies the link where there is no such menu, and says so", async () => {
		const writeText = vi
			.spyOn(navigator.clipboard, "writeText")
			.mockResolvedValue();
		await openPanel();
		expect(screen.queryByRole("button", { name: "Share link" })).toBeNull();
		expect(button("Copy link")).toHaveClass("gold");
		await tap("Copy link");
		expect(writeText).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(/\/room\/teamquest-1$/),
		);
		expect(button("Copied")).toBeInTheDocument();
	});

	it("shows the link when it can't be copied", async () => {
		vi.spyOn(console, "error").mockReturnValue();
		vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("No"));
		give("share", async () => {});
		await openPanel();
		await tap("Copy link");
		expect(screen.getByRole("alert")).toHaveTextContent(/by hand/);
		expect(linkField()).toHaveValue(
			new URL("/room/teamquest-1", window.location.href).href,
		);
	});

	it("says when the link isn't there yet, or can't be", async () => {
		const { set, host } = await renderRoom(
			true,
			lobby(0, [HOST], {}, { server: "connecting" }),
		);
		const note = () => screen.getByRole("status").textContent;
		expect(button("Getting link…")).toBeDisabled();
		expect(note()).toMatch(/^Keep this page open and your screen on\./);

		await set(lobby(0, [HOST], {}, { server: "unreachable" }));
		expect(button("No link")).toBeDisabled();
		expect(note()).toMatch(/isn't answering, .* You can still play with bots\.$/);
		fireEvent.click(button("Start"));
		expect(host.start).toHaveBeenCalledOnce();

		await set(lobby(0, BOTH, {}, { server: "unreachable" }));
		expect(note()).toMatch(/You can still start with everyone who is here\.$/);

		await set(lobby(0, [HOST]));
		expect(button("Invite")).toBeEnabled();
		expect(note()).toMatch(/The match runs on your phone\.$/);
	});

	it("tells a Guest why there is no link, but nothing about hosting", async () => {
		const { set } = await renderRoom(false, lobby(1));
		const note = () => screen.getByRole("status");
		expect(note()).toHaveTextContent(/^Waiting for the Host/);
		await set(lobby(1, BOTH, {}, { server: "unreachable" }));
		expect(note()).toHaveTextContent(
			/isn't answering, so nobody new can join for now\. Waiting for the Host/,
		);
	});

	it("keeps an open panel when the server stops answering", async () => {
		const { set } = await openPanel();
		await set(lobby(0, [HOST], {}, { server: "unreachable" }));
		const panel = within(screen.getByRole("dialog"));
		expect(panel.queryByRole("button", { name: "Copy link" })).toBeNull();
		expect(panel.getByRole("status")).toHaveTextContent(
			/The link will be here once the server answers\.$/,
		);
		await set(lobby(0, [HOST]));
		expect(panel.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
	});
});

describe("the screen of a Host's phone", () => {
	/** A stand-in for the browser's wake lock. */
	const giveWakeLock = () => {
		const locks: { released: boolean; release: () => Promise<void> }[] = [];
		const request = vi.fn(async () => {
			const lock = {
				released: false,
				release: async () => void (lock.released = true),
			};
			locks.push(lock);
			return lock;
		});
		give("wakeLock", { request });
		const held = () => locks.filter(({ released }) => !released).length;
		return { request, locks, held };
	};
	let visibility: DocumentVisibilityState;
	const show = (next: DocumentVisibilityState) =>
		act(async () => {
			visibility = next;
			document.dispatchEvent(new Event("visibilitychange"));
		});
	const match: RoomState = {
		phase: "match",
		players: BOTH,
		playerId: 0,
		match: 1,
		bots: [1, 2, 4, 5],
		pause: null,
	};

	beforeEach(() => {
		visibility = "visible";
		vi.spyOn(document, "visibilityState", "get").mockImplementation(
			() => visibility,
		);
	});
	afterEach(takeBack);

	it("stays on from the lobby until they leave", async () => {
		const { request, held } = giveWakeLock();
		const { set, router } = await renderRoom(true, lobby(0, [HOST]));
		expect(held()).toBe(1);
		await set(match);
		await set(lobby(0, [HOST]));
		expect(held()).toBe(1);
		expect(request).toHaveBeenCalledExactlyOnceWith("screen");

		await act(() => router.navigate("/"));
		expect(held()).toBe(0);
		await show("visible");
		expect(held()).toBe(0);
	});

	it("stays on again after they were in another app", async () => {
		const { locks, held } = giveWakeLock();
		const { set } = await renderRoom(true, lobby(0));
		await set(match);
		// The browser takes it back.
		for (const lock of locks) lock.released = true;
		await show("hidden");
		expect(held()).toBe(0);
		await show("visible");
		expect(held()).toBe(1);
	});

	it("may turn off once the Room is closed", async () => {
		const { held } = giveWakeLock();
		const { set } = await renderRoom(true, lobby(0));
		await set({ phase: "closed", problem: "over" });
		expect(held()).toBe(0);
	});

	it("lets go of a wake lock that comes after they have left", async () => {
		const { request, held } = giveWakeLock();
		const make = request.getMockImplementation()!;
		let answer = () => {};
		request.mockImplementation(async () => {
			await new Promise<void>((resolve) => (answer = resolve));
			return make();
		});
		const { router } = await renderRoom(true, lobby(0, [HOST]));
		await act(() => router.navigate("/"));
		await act(async () => answer());
		expect(held()).toBe(0);
	});

	it("asks again with the next tap if the browser refuses", async () => {
		const { request, held } = giveWakeLock();
		request.mockRejectedValueOnce(new DOMException("No", "NotAllowedError"));
		await renderRoom(true, lobby(0));
		expect(held()).toBe(0);
		await act(async () => {
			fireEvent.click(button("Mute sounds"));
		});
		expect(held()).toBe(1);
	});

	it("does without in a browser that has no wake lock", async () => {
		const { set } = await renderRoom(true, lobby(0));
		await set(match);
		await show("visible");
		await set(lobby(0));
		expect(button("Start")).toBeInTheDocument();
	});

	it("isn't kept on for a Guest, or on a computer", async () => {
		const { request } = giveWakeLock();
		await renderRoom(false, lobby(1));
		cleanup();
		showOn({ width: 1440, height: 900, touch: false });
		await renderRoom(true, lobby(0));
		expect(request).not.toHaveBeenCalled();
	});
});

describe("joining a running match on a phone", () => {
	it("shows whose Heroes are free, played and reserved", async () => {
		const { set, sit, rename } = await renderRoom(false, {
			phase: "choosing",
			players: [HOST],
			playerId: 5,
			bots: [1, 2, 3, 4, 5],
			open: [1, 3, 4, 5],
		});
		expect(platesOf("Blue")).toEqual([
			"KnightAna",
			"ArcherBotTake over",
			"MageReserved",
		]);
		expect(button("Blue Mage: Reserved")).toBeDisabled();
		expect(screen.getByText(/^A reserved Hero is kept/)).toBeInTheDocument();
		fireEvent.click(button("Play as Blue Archer: Bot"));
		expect(sit).toHaveBeenCalledExactlyOnceWith(1);

		// The Host doesn't answer yet, but the button knows the name.
		fireEvent.click(button("Change your name: Player 6"));
		fireEvent.change(screen.getByLabelText("Your name:"), {
			target: { value: "Rui" },
		});
		expect(rename).toHaveBeenCalledExactlyOnceWith("Rui");
		fireEvent.click(button("Done"));
		expect(button("Change your name: Rui")).toBeInTheDocument();

		// A smaller match, without anyone to wait for.
		await set({
			phase: "choosing",
			players: [HOST],
			playerId: 5,
			bots: [3],
			open: [3],
		});
		expect(platesOf("Blue")).toEqual(["KnightAna"]);
		expect(platesOf("Red")).toEqual(["KnightBotTake over"]);
		expect(screen.queryByText(/^A reserved Hero is kept/)).toBeNull();
	});
});
