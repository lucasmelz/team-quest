import { act, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type Player,
	type RoomProblem,
	type RoomSession,
	type RoomState,
	createRoomStore,
} from "../online/session/room";
import type { LoadOnlineGame, OpenOnlineGame, OpenRoom } from "./RoomRoute";
import { appRoutes } from "./routes";

const HOST: Player = { id: 0, team: "blue", heroClass: "knight" };
const GUEST: Player = { id: 1, team: "red", heroClass: "knight" };
const BOTH = [HOST, GUEST];

/** Opens a Room whose session and game are stand-ins. */
const renderRoom = async (isHost: boolean) => {
	const store = createRoomStore();
	const leave = vi.fn();
	const host = { start: vi.fn(), endMatch: vi.fn() };
	const session: RoomSession = {
		getState: store.getState,
		subscribe: store.subscribe,
		look: () => null,
		control: vi.fn(),
		host: isHost ? host : null,
		leave,
	};
	const openRoom = vi.fn<OpenRoom>(async () => session);
	const closeGame = vi.fn();
	const openGame = vi.fn<OpenOnlineGame>(() => closeGame);
	const loadOnlineGame = vi.fn<LoadOnlineGame>(async () => openGame);
	const router = createMemoryRouter(
		appRoutes({ loadGame: vi.fn(), loadOnlineGame, openRoom }),
		{ initialEntries: ["/room/teamquest-1"] },
	);
	render(<RouterProvider router={router} />);
	await act(async () => {});
	return {
		set: (state: RoomState) => act(async () => store.set(state)),
		host,
		leave,
		openRoom,
		openGame,
		closeGame,
		router,
	};
};

const button = (name: string) => screen.getByRole("button", { name });
const players = () =>
	screen.getAllByRole("listitem").map(({ textContent }) => textContent);

afterEach(() => vi.restoreAllMocks());

describe("the lobby", () => {
	it("lets the Host start once a friend is here", async () => {
		const { set, host, openRoom } = await renderRoom(true);
		expect(openRoom).toHaveBeenCalledExactlyOnceWith("teamquest-1");
		expect(screen.getByRole("heading")).toHaveTextContent("Connecting…");

		await set({ phase: "lobby", players: [HOST], playerId: 0 });
		expect(players()).toEqual(["Blue Knight (you)"]);
		expect(button("Start")).toBeDisabled();

		await set({ phase: "lobby", players: BOTH, playerId: 0 });
		expect(players()).toEqual(["Blue Knight (you)", "Red Knight"]);
		fireEvent.click(button("Start"));
		expect(host.start).toHaveBeenCalledOnce();
	});

	it("tells a Guest to wait", async () => {
		const { set } = await renderRoom(false);
		await set({ phase: "lobby", players: BOTH, playerId: 1 });

		expect(players()).toEqual(["Blue Knight", "Red Knight (you)"]);
		expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
		expect(screen.getByText(/Waiting for the Host/)).toBeInTheDocument();
	});

	it("has a link to the Room to copy", async () => {
		const writeText = vi
			.spyOn(navigator.clipboard, "writeText")
			.mockResolvedValue();
		const { set } = await renderRoom(true);
		await set({ phase: "lobby", players: [HOST], playerId: 0 });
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
			await set({ phase: "match", players: BOTH, playerId: 0, match });
			expect(openGame).toHaveBeenCalledTimes(match);
			expect(openGame.mock.calls.at(-1)?.[1].playerId).toBe(0);
			// Someone who leaves doesn't disturb it.
			await set({ phase: "match", players: [HOST], playerId: 0, match });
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

			await set({ phase: "lobby", players: [HOST], playerId: 0 });
			expect(closeGame).toHaveBeenCalledTimes(match);
			expect(screen.queryByRole("dialog")).toBeNull();
		}
	});

	it("leaves the Room together with the page", async () => {
		const { set, leave, closeGame } = await renderRoom(false);
		await set({ phase: "match", players: BOTH, playerId: 1, match: 1 });
		expect(leave).not.toHaveBeenCalled();

		await act(async () => {
			fireEvent.click(screen.getByRole("link", { name: "Leave" }));
		});
		expect(closeGame).toHaveBeenCalledOnce();
		expect(leave).toHaveBeenCalledOnce();
	});

	it("leaves when the page is closed, and comes back with it", async () => {
		const { set, leave, openRoom } = await renderRoom(false);
		await set({ phase: "lobby", players: BOTH, playerId: 1 });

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
		["started", "The match has started", "Try again"],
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
				loadGame: vi.fn(),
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
