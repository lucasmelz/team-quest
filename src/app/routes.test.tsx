import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { LoadGame, OpenGame } from "./PracticeRoute";
import type { LoadOnlineGame, OpenRoom } from "./RoomRoute";
import { keepRemoved, readHostedRoom } from "../online/hostedRoom";
import { appRoutes } from "./routes";

/** Stands in for Phaser, which needs a real canvas. */
const fakeGame = () => {
	const destroy = vi.fn();
	const restart = vi.fn();
	const openGame = vi.fn<OpenGame>((parent) => {
		parent.append(document.createElement("canvas"));
		return { restart, destroy };
	});
	const loadGame = vi.fn<LoadGame>(async () => openGame);
	return { destroy, restart, openGame, loadGame };
};

const renderApp = (path: string, loadGame?: LoadGame) => {
	const loadOnlineGame = vi.fn<LoadOnlineGame>();
	const openRoom = vi.fn<OpenRoom>(() => new Promise(() => {}));
	const router = createMemoryRouter(
		appRoutes({ loadGame, loadOnlineGame, openRoom }),
		{ initialEntries: [path] },
	);
	render(<RouterProvider router={router} />);
	return Object.assign(router, { openRoom });
};

const click = (name: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("link", { name }));
	});

describe("start menu", () => {
	it("shows without loading the game or PeerJS", () => {
		const { loadGame } = fakeGame();
		const { openRoom } = renderApp("/", loadGame);

		expect(
			screen.getByRole("heading", { name: "Team Quest" }),
		).toBeInTheDocument();
		expect(loadGame).not.toHaveBeenCalled();
		// Only this loads PeerJS.
		expect(openRoom).not.toHaveBeenCalled();
	});

	it("opens a new Room that this tab hosts", async () => {
		const router = renderApp("/", fakeGame().loadGame);

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Play" }));
		});

		const id = router.openRoom.mock.calls[0]?.[0] ?? "";
		expect(id).toMatch(/^teamquest-[0-9a-f]{16}$/);
		expect(router.state.location.pathname).toBe(`/room/${id}`);
		expect(readHostedRoom(id)?.token).toMatch(/^[0-9a-f]{32}$/);
		expect(readHostedRoom("teamquest-another")).toBeNull();

		// It keeps whom the Host has removed, for after a refresh.
		keepRemoved(id, "one");
		keepRemoved(id, "two");
		expect(readHostedRoom(id)?.removed).toEqual(["one", "two"]);
	});

	it("has no way to the practice match, which is only for development", async () => {
		const { loadGame } = fakeGame();
		renderApp("/", loadGame);
		expect(screen.queryByText(/practice/i)).toBeNull();
		cleanup();

		const router = renderApp("/practice");
		await screen.findByRole("heading", { name: "Team Quest" });
		expect(router.state.location.pathname).toBe("/");
	});

	it("opens for an unknown URL", async () => {
		const router = renderApp("/nowhere", fakeGame().loadGame);

		expect(
			await screen.findByRole("heading", { name: "Team Quest" }),
		).toBeInTheDocument();
		expect(router.state.location.pathname).toBe("/");
	});
});

describe("practice", () => {
	it("opens one game per visit and destroys it on leaving", async () => {
		const { destroy, openGame, loadGame } = fakeGame();
		const router = renderApp("/", loadGame);

		for (const visit of [1, 2, 3]) {
			await act(() => router.navigate("/practice"));
			expect(openGame).toHaveBeenCalledTimes(visit);
			expect(destroy).toHaveBeenCalledTimes(visit - 1);
			expect(document.querySelectorAll("canvas")).toHaveLength(1);

			await click("Leave");
			expect(destroy).toHaveBeenCalledTimes(visit);
			expect(document.querySelectorAll("canvas")).toHaveLength(0);
		}
	});

	it("changes the player's class and gear without reopening the game", async () => {
		const { openGame, loadGame } = fakeGame();
		renderApp("/practice", loadGame);
		await screen.findByRole("button", { name: "Archer", pressed: true });
		const getLoadout = openGame.mock.calls[0]?.[1].getLoadout;
		const press = (name: string) =>
			fireEvent.click(screen.getByRole("button", { name }));

		expect(getLoadout?.()).toMatchObject({
			heroClass: "archer",
			gear: { armour: "chainmail", weapon: "bow" },
		});
		press("Armour: chainmail");
		expect(getLoadout?.().gear.armour).toBe("plate");
		// There is only one bow to choose.
		expect(screen.queryByRole("button", { name: /Weapon/ })).toBeNull();

		press("Knight");
		expect(getLoadout?.()).toMatchObject({
			heroClass: "knight",
			gear: { armour: "chainmail", weapon: "mace" },
		});
		press("Weapon: mace");
		expect(getLoadout?.().gear.weapon).toBe("saber");

		press("Mage");
		expect(getLoadout?.()).toMatchObject({
			heroClass: "mage",
			gear: { armour: "brown-robe", helmet: "brown-hat", weapon: "staff" },
		});

		// Each class keeps its own gear.
		press("Archer");
		expect(getLoadout?.().gear.armour).toBe("plate");
		expect(openGame).toHaveBeenCalledOnce();
	});

	it("changes the bots' level without reopening the game", async () => {
		const { openGame, loadGame } = fakeGame();
		renderApp("/practice", loadGame);
		await screen.findByRole("button", { name: "Normal bots", pressed: true });
		const getDifficulty = openGame.mock.calls[0]?.[1].getDifficulty;
		expect(getDifficulty?.()).toBe("normal");

		fireEvent.click(screen.getByRole("button", { name: "Easy bots" }));
		expect(getDifficulty?.()).toBe("easy");
		expect(
			screen.getByRole("button", { name: "Easy bots", pressed: true }),
		).toBeInTheDocument();
		expect(openGame).toHaveBeenCalledOnce();
	});

	it("shows the results of a match until a new one starts", async () => {
		const { openGame, restart, loadGame } = fakeGame();
		renderApp("/practice", loadGame);
		await screen.findByRole("button", { name: "Archer", pressed: true });
		const onEnded = openGame.mock.calls[0]?.[1].onEnded;
		expect(screen.queryByRole("dialog")).toBeNull();

		act(() =>
			onEnded?.({
				result: { end: "core", winner: "red", decidedBy: "core-health" },
				heroes: [],
				playerId: 0,
			}),
		);
		expect(screen.getByRole("dialog", { name: "Red wins!" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Play again" }));
		expect(restart).toHaveBeenCalledOnce();

		act(() => onEnded?.(null));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(openGame).toHaveBeenCalledOnce();
	});

	it("can start late, to try out the end of a match", async () => {
		for (const [path, startStep] of [
			["/practice", 0],
			["/practice?time=11:50", 710 * 30],
		] as const) {
			const { openGame, loadGame } = fakeGame();
			renderApp(path, loadGame);
			await vi.waitFor(() => expect(openGame).toHaveBeenCalledOnce());

			expect(openGame.mock.calls[0]?.[1]).toMatchObject({ startStep });
		}
	});

	it("opens no game when the player leaves while it is loading", async () => {
		const { openGame } = fakeGame();
		let finishLoading = () => {};
		renderApp(
			"/practice",
			() =>
				new Promise((resolve) => {
					finishLoading = () => resolve(openGame);
				}),
		);

		await click("Leave");
		await act(async () => finishLoading());

		expect(openGame).not.toHaveBeenCalled();
	});

	it("says so when the game cannot load", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		renderApp("/practice", () => Promise.reject(new Error("offline")));

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"The game could not load.",
		);
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
	});
});
