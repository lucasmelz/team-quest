import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type Player,
	type RoomProblem,
	type RoomSession,
	type RoomState,
	type Settings,
	createRoomStore,
} from "../online/session/room";
import { loadName } from "../online/profile";
import type { LoadOnlineGame, OpenOnlineGame, OpenRoom } from "./RoomRoute";
import { FIRST_BOT_ORDER } from "../sim/seats";
import type { HeroState } from "../sim/state";
import { appRoutes } from "./routes";

const HOST: Player = { id: 0, name: "Ana", seat: 0 };
/** Plays the Red Knight, and has no name yet. */
const GUEST: Player = { id: 1, name: "", seat: 3 };
const BOTH = [HOST, GUEST];

/** The lobby as someone sees it. */
const lobby = (
	playerId: number,
	players: readonly Player[] = BOTH,
	settings: Partial<Settings> = {},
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
});

/** The first match, or another one, as someone sees it. */
const matchFor = (
	playerId: number,
	changes: Partial<RoomState & { phase: "match" }> = {},
): RoomState => ({
	phase: "match",
	players: BOTH,
	playerId,
	match: 1,
	bots: [1, 2, 4, 5],
	isPaused: false,
	...changes,
});

/** Opens a Room whose session and game are stand-ins. */
const renderRoom = async (isHost: boolean) => {
	const store = createRoomStore();
	const leave = vi.fn();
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
		leave,
	};
	const openRoom = vi.fn<OpenRoom>(async () => session);
	const closeGame = vi.fn();
	const openGame = vi.fn<OpenOnlineGame>(() => closeGame);
	const loadOnlineGame = vi.fn<LoadOnlineGame>(async () => openGame);
	const router = createMemoryRouter(
		appRoutes({ loadOnlineGame, openRoom }),
		{ initialEntries: ["/room/teamquest-1"] },
	);
	render(<RouterProvider router={router} />);
	await act(async () => {});
	return {
		set: (state: RoomState) => act(async () => store.set(state)),
		host,
		sit,
		rename,
		leave,
		openRoom,
		openGame,
		closeGame,
		router,
	};
};

const button = (name: string) => screen.getByRole("button", { name });
/** Who has the Seats of a team, from the Knight to the Mage. */
const seatsOf = (team: string) =>
	within(screen.getByRole("region", { name: `${team} team` }))
		.getAllByRole("listitem")
		.map((seat) => seat.querySelector(".hero-status > span")?.textContent);
afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
});

describe("the lobby", () => {
	it("lets the Host start at any time, with bots for the free Seats", async () => {
		const { set, host, openRoom } = await renderRoom(true);
		expect(openRoom).toHaveBeenCalledExactlyOnceWith("teamquest-1");
		expect(screen.getByRole("heading")).toHaveTextContent("Connecting…");

		await set(lobby(0, [HOST]));
		expect(seatsOf("Blue")).toEqual(["You", "Bot", "Bot"]);
		expect(seatsOf("Red")).toEqual(["Bot", "Bot", "Bot"]);
		expect(screen.getByText(/^Bots play/)).toBeInTheDocument();
		fireEvent.click(button("Start"));
		expect(host.start).toHaveBeenCalledOnce();
	});

	it("lets the Host pick the team size and the bots' level", async () => {
		const { set, host } = await renderRoom(true);
		await set(lobby(0));
		expect(button("3v3")).toHaveAttribute("aria-pressed", "true");
		expect(button("Medium")).toHaveAttribute("aria-pressed", "true");
		const levels = within(screen.getByRole("group", { name: "Bots" }));
		expect(
			levels.getAllByRole("button").map(({ textContent }) => textContent),
		).toEqual(["Easy", "Medium", "Difficult"]);

		fireEvent.click(button("1v1"));
		expect(host.setTeamSize).toHaveBeenCalledExactlyOnceWith(1);
		fireEvent.click(button("Easy"));
		expect(host.setDifficulty).toHaveBeenCalledExactlyOnceWith("easy");

		await set(lobby(0, BOTH, { teamSize: 1, difficulty: "easy" }));
		expect(button("1v1")).toHaveAttribute("aria-pressed", "true");
		expect(button("Easy")).toHaveAttribute("aria-pressed", "true");
		expect(seatsOf("Blue")).toEqual(["You", "Left out", "Left out"]);
		expect(seatsOf("Red")).toEqual(["Player 2", "Team full", "Team full"]);
		expect(screen.getByText(/^Each team has one Hero/)).toBeInTheDocument();
	});

	it("says why a team size is too small", async () => {
		const { set } = await renderRoom(true);
		const friends = [2, 3, 4].map((id): Player => ({ id, name: "", seat: id }));
		for (const [others, disabled, reason] of [
			[[GUEST], [], null],
			[[{ ...GUEST, seat: 1 }], ["1v1"], "1v1 is too small: Blue has 2 people."],
			[
				[{ ...GUEST, seat: 1 }, ...friends],
				["1v1", "2v2"],
				"1v1 and 2v2 are too small: Blue has 3 people and Red has 2 people.",
			],
		] as const) {
			await set(lobby(0, [HOST, ...others]));
			const sizes = within(screen.getByRole("group", { name: "Team size" }));
			const isDisabled = (each: HTMLElement) => each.matches(":disabled");
			expect(
				sizes.getAllByRole("button").filter(isDisabled).map((each) => each.textContent),
			).toEqual(disabled);
			if (reason) expect(sizes.getByText(reason)).toBeInTheDocument();
			else expect(sizes.queryByText(/too small/)).toBeNull();
		}
	});

	it("lets the Host remove everyone else", async () => {
		const { set, host } = await renderRoom(true);
		await set(lobby(0));

		expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(1);
		fireEvent.click(button("Remove Player 2"));
		expect(host.remove).toHaveBeenCalledExactlyOnceWith(1);
	});

	it("lets the Host swap a bot's class for one that is left out", async () => {
		const { set, host } = await renderRoom(true);
		const swaps = () => screen.queryAllByRole("button", { name: /^Swap/ });
		// With three on each team, no class is left out.
		await set(lobby(0));
		expect(swaps()).toEqual([]);

		await set(lobby(0, [HOST], { teamSize: 2 }));
		expect(seatsOf("Blue")).toEqual(["You", "Bot", "Left out"]);
		expect(seatsOf("Red")).toEqual(["Bot", "Bot", "Left out"]);
		expect(swaps().map(({ title }) => title)).toEqual(
			Array(3).fill("Swap for the Mage"),
		);
		fireEvent.click(button("Swap the bot's Red Knight for the Mage"));
		expect(host.swapBot).toHaveBeenCalledExactlyOnceWith(3);

		const botOrder = [0, 1, 2, 5, 4, 3];
		await set(lobby(0, [HOST], { teamSize: 2, botOrder }));
		expect(seatsOf("Red")).toEqual(["Left out", "Bot", "Bot"]);
	});

	it("shows a Guest the same, but only lets them move and wait", async () => {
		const { set, sit } = await renderRoom(false);
		await set(lobby(1, BOTH, { teamSize: 2, difficulty: "easy" }));

		expect(seatsOf("Blue")).toEqual(["Ana", "Bot", "Left out"]);
		expect(seatsOf("Red")).toEqual(["You", "Bot", "Left out"]);
		expect(screen.getByText(/^2v2, with bots on Easy/)).toHaveTextContent(
			/Waiting for the Host/,
		);
		const names = screen
			.getAllByRole("button")
			.filter((each) => !each.matches(":disabled"))
			.map((each) => each.getAttribute("aria-label") ?? each.textContent);
		expect(names).toEqual([
			"Copy link",
			"Play as Blue Archer: Bot",
			"Play as Blue Mage: Left out",
			"Red Knight: You",
			"Play as Red Archer: Bot",
			"Play as Red Mage: Left out",
		]);
		expect(button("Red Knight: You")).toHaveAttribute("aria-pressed", "true");
		expect(button("Blue Knight: Ana")).toBeDisabled();

		fireEvent.click(button("Red Knight: You"));
		expect(sit).not.toHaveBeenCalled();
		fireEvent.click(button("Play as Blue Mage: Left out"));
		expect(sit).toHaveBeenCalledExactlyOnceWith(2);
		// The Host decides, so nothing has changed yet.
		expect(seatsOf("Red")[0]).toBe("You");
	});

	it("offers no Hero of a team that is full", async () => {
		const { set } = await renderRoom(false);
		await set(lobby(1, BOTH, { teamSize: 1 }));

		expect(button("Blue Mage: Team full")).toBeDisabled();
		expect(screen.queryByRole("button", { name: /^Play as Blue/ })).toBeNull();
		expect(screen.getAllByRole("button", { name: /^Play as Red/ })).toHaveLength(2);
	});

	it("takes a name, which the browser remembers", async () => {
		const { set, rename } = await renderRoom(false);
		await set(lobby(1));
		const field = screen.getByLabelText<HTMLInputElement>("Your name:");
		expect(field.value).toBe("");
		expect(field.placeholder).toBe("Player 2");

		fireEvent.change(field, { target: { value: "Bo " } });
		expect(rename).toHaveBeenCalledExactlyOnceWith("Bo ");
		expect(loadName()).toBe("Bo ");

		// What comes back from the Host doesn't disturb the typing.
		await set(lobby(1, [HOST, { ...GUEST, name: "Bo" }]));
		expect(field.value).toBe("Bo ");
	});

	it("has a link to the Room to copy", async () => {
		const writeText = vi
			.spyOn(navigator.clipboard, "writeText")
			.mockResolvedValue();
		const { set } = await renderRoom(true);
		await set(lobby(0, [HOST]));
		const link = screen.getByLabelText<HTMLInputElement>(/Send this link/);
		expect(link.value).toMatch(/\/room\/teamquest-1$/);

		await act(async () => {
			fireEvent.click(button("Copy link"));
		});
		expect(writeText).toHaveBeenCalledExactlyOnceWith(link.value);
		expect(button("Copied")).toBeInTheDocument();
	});
});

describe("a match in a Room", () => {
	it("opens a game for each match, and closes it after that", async () => {
		const { set, host, openGame, closeGame } = await renderRoom(true);
		for (const match of [1, 2]) {
			await set(matchFor(0, { match }));
			expect(openGame).toHaveBeenCalledTimes(match);
			expect(openGame.mock.calls.at(-1)?.[1].playerId).toBe(0);
			// Someone who leaves doesn't disturb it.
			await set(matchFor(0, { match, players: [HOST], bots: [1, 2, 3, 4, 5] }));
			expect(openGame.mock.calls.at(-1)?.[1].getBots()).toEqual([1, 2, 3, 4, 5]);
			expect(openGame).toHaveBeenCalledTimes(match);
			expect(closeGame).toHaveBeenCalledTimes(match - 1);

			act(() =>
				openGame.mock.calls.at(-1)?.[1].onEnded({
					result: { end: "time", winner: "red", decidedBy: "kills" },
					heroes: [],
					playerId: 0,
				}),
			);
			expect(screen.getByRole("dialog", { name: "Red wins!" })).toBeVisible();
			fireEvent.click(button("Back to the lobby"));
			expect(host.endMatch).toHaveBeenCalledTimes(match);

			await set(lobby(0, [HOST]));
			expect(closeGame).toHaveBeenCalledTimes(match);
			expect(screen.queryByRole("dialog")).toBeNull();
		}
	});

	it("shows a Guest who played whom, and waits for the Host", async () => {
		const { set, openGame } = await renderRoom(false);
		await set(matchFor(1));
		// Their Hero has the id of their Seat.
		expect(openGame.mock.calls[0]?.[1].playerId).toBe(3);

		const gear = { weapon: 0, armour: 0, boots: 0 };
		const hero = { kills: 0, deaths: 0, damage: 0, gear } as HeroState;
		act(() =>
			openGame.mock.calls[0]?.[1].onEnded({
				result: { end: "core", winner: "red", decidedBy: "core-health" },
				heroes: [
					{ ...hero, id: 0, team: "blue", heroClass: "knight" },
					{ ...hero, id: 3, team: "red", heroClass: "knight" },
					{ ...hero, id: 4, team: "red", heroClass: "archer" },
				],
				playerId: 3,
			}),
		);
		const rows = () =>
			screen
				.getAllByRole("row")
				.slice(1)
				.map(({ children }) =>
					[children[0], children[1]].map((cell) => cell?.textContent),
				);
		expect(rows()).toEqual([
			["Blue Knight", "Ana"],
			["Red Knight (you)", "Player 2"],
			["Red Archer", "Bot"],
		]);
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByText(/The Host can now take/)).toBeInTheDocument();
	});

	it("leaves the Room together with the page", async () => {
		const { set, leave, closeGame } = await renderRoom(false);
		await set(matchFor(1));
		expect(leave).not.toHaveBeenCalled();

		await act(async () => {
			fireEvent.click(screen.getByRole("link", { name: "Leave" }));
		});
		expect(closeGame).toHaveBeenCalledOnce();
		expect(leave).toHaveBeenCalledOnce();
	});

	it("leaves when the page is closed, and comes back with it", async () => {
		const { set, leave, openRoom } = await renderRoom(false);
		await set(lobby(1));

		fireEvent(window, new Event("pagehide"));
		expect(leave).toHaveBeenCalledOnce();
		expect(openRoom).toHaveBeenCalledOnce();

		const shown = Object.assign(new Event("pageshow"), { persisted: true });
		await act(async () => {
			fireEvent(window, shown);
		});
		expect(openRoom).toHaveBeenCalledTimes(2);
	});
});

describe("pausing", () => {
	const pressEsc = (options = {}) =>
		fireEvent.keyDown(window, { key: "Escape", ...options });

	it("works with Esc, and ends with Esc or the button", async () => {
		const { set, host } = await renderRoom(true);
		const alone = { players: [HOST], bots: [1, 2, 3, 4, 5] };
		await set(matchFor(0, alone));
		fireEvent.keyDown(window, { key: "w" });
		expect(host.setPaused).not.toHaveBeenCalled();
		pressEsc();
		// Held down, it is still one press.
		pressEsc({ repeat: true });
		expect(host.setPaused.mock.calls).toEqual([[true]]);

		await set(matchFor(0, { ...alone, isPaused: true }));
		expect(screen.getByRole("dialog", { name: "Paused" })).toBeVisible();
		pressEsc();
		fireEvent.click(button("Go on"));
		expect(host.setPaused.mock.calls).toEqual([[true], [false], [false]]);

		await set(matchFor(0, alone));
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("coming in during a match", () => {
	const choosing = (
		players: readonly Player[],
		bots: readonly number[],
		open: readonly number[],
	): RoomState => ({ phase: "choosing", playerId: 2, players, bots, open });

	it("offers the Heroes of bots, and no others", async () => {
		const { set, sit, openGame } = await renderRoom(false);
		// Someone left the Blue Mage a moment ago, and Player 2 is away.
		await set(choosing(BOTH, [1, 2, 3, 4, 5], [1, 4, 5]));

		expect(seatsOf("Blue")).toEqual(["Ana", "Bot", "Reserved"]);
		expect(seatsOf("Red")).toEqual(["Player 2", "Bot", "Bot"]);
		expect(screen.getByText(/^A reserved Hero is kept/)).toBeInTheDocument();
		expect(button("Blue Knight: Ana")).toBeDisabled();
		expect(button("Blue Mage: Reserved")).toBeDisabled();
		expect(button("Red Knight: Player 2")).toBeDisabled();
		fireEvent.click(button("Play as Red Mage: Bot"));
		expect(sit).toHaveBeenCalledExactlyOnceWith(5);

		expect(openGame).not.toHaveBeenCalled();
		await set(
			matchFor(2, { players: [...BOTH, { id: 2, name: "", seat: 5 }] }),
		);
		expect(openGame.mock.calls[0]?.[1].playerId).toBe(5);
	});

	it("shows only the Heroes that are in the match", async () => {
		const { set } = await renderRoom(false);
		await set(choosing([HOST], [4], [4]));
		expect(seatsOf("Blue")).toEqual(["Ana"]);
		expect(seatsOf("Red")).toEqual(["Bot"]);
		expect(screen.queryByText(/reserved/)).toBeNull();
	});

	it("takes a name first", async () => {
		const { set, rename } = await renderRoom(false);
		await set(choosing([HOST], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]));
		const field = screen.getByLabelText<HTMLInputElement>("Your name:");
		expect(field.placeholder).toBe("Player 3");
		fireEvent.change(field, { target: { value: "Cleo" } });
		expect(rename).toHaveBeenCalledExactlyOnceWith("Cleo");
		expect(loadName()).toBe("Cleo");
	});
});

describe("a Room that is closed to the player", () => {
	it("asks someone with another version to refresh", async () => {
		const reload = vi
			.spyOn(window.location, "reload")
			.mockImplementation(() => {});
		const { set } = await renderRoom(false);
		await set({ phase: "closed", problem: "version" });

		expect(screen.getByRole("alert")).toHaveTextContent(/different versions/);
		fireEvent.click(button("Refresh"));
		expect(reload).toHaveBeenCalledOnce();
	});

	it.each<[RoomProblem, string, string]>([
		["could-not-connect", "Couldn't connect", "Try again"],
		["not-found", "Room not found", "Open a Room"],
		["full", "Room full", "Open a Room"],
		["elsewhere", "Open in another tab", "Play here"],
		["removed", "You were removed", "Open a Room"],
		["host-lost", "The Host is gone", "Try again"],
	])("says why and what to do: %s", async (problem, title, next) => {
		const { set } = await renderRoom(false);
		await set({ phase: "closed", problem });

		expect(screen.getByRole("heading")).toHaveTextContent(title);
		expect(button(next)).toBeInTheDocument();
	});

	it("can lead to a Room of the player's own", async () => {
		const { set, leave, router } = await renderRoom(false);
		await set({ phase: "closed", problem: "full" });

		await act(async () => {
			fireEvent.click(button("Open a Room"));
		});
		expect(leave).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toMatch(/^\/room\/teamquest-.{16}$/);
	});

	it("says so when the Room's code cannot load", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const router = createMemoryRouter(
			appRoutes({
				loadOnlineGame: vi.fn(),
				openRoom: () => Promise.reject(new Error("offline")),
			}),
			{ initialEntries: ["/room/teamquest-1"] },
		);
		render(<RouterProvider router={router} />);

		expect(await screen.findByRole("alert")).toHaveTextContent(/Try again/);
		expect(logged).toHaveBeenCalledOnce();
	});
});
