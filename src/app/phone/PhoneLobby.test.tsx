import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
	return { set, host, sit, rename };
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

	it("has the link behind Invite, or why there is none", async () => {
		const writeText = vi
			.spyOn(navigator.clipboard, "writeText")
			.mockResolvedValue();
		const { set } = await renderRoom(true, lobby(0, [HOST]));
		fireEvent.click(button("Invite"));
		await act(async () => {
			fireEvent.click(button("Copy link"));
		});
		expect(writeText).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(/\/room\/teamquest-1$/),
		);
		expect(button("Copied")).toBeInTheDocument();

		await set(lobby(0, [HOST], {}, { server: "unreachable" }));
		expect(screen.queryByRole("button", { name: /^Cop/ })).toBeNull();
		expect(screen.getByRole("status")).toHaveTextContent(
			/isn't answering, .* You can still play with bots\./,
		);
	});

	it("shows only the icon of Leave where there is little room", async () => {
		await renderRoom(true, lobby(0));
		const leave = screen.getByRole("link", { name: "Leave" });
		expect(leave).toHaveTextContent("Leave");
		showOn({ ...PHONE, width: 667, height: 331 });
		expect(leave).toHaveTextContent("");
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
