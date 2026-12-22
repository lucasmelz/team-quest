import { act, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { LoadGame } from "./PracticeRoute";
import { appRoutes } from "./routes";

/** Stands in for Phaser, which needs a real canvas. */
const fakeGame = () => {
	const destroy = vi.fn();
	const openGame = vi.fn((parent: HTMLElement) => {
		parent.append(document.createElement("canvas"));
		return { destroy };
	});
	const loadGame = vi.fn<LoadGame>(async () => openGame);
	return { destroy, openGame, loadGame };
};

const renderApp = (path: string, loadGame: LoadGame) => {
	const router = createMemoryRouter(appRoutes({ loadGame }), {
		initialEntries: [path],
	});
	render(<RouterProvider router={router} />);
	return router;
};

const click = (name: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("link", { name }));
	});

describe("start menu", () => {
	it("shows without loading the game", () => {
		const { loadGame } = fakeGame();
		renderApp("/", loadGame);

		expect(
			screen.getByRole("heading", { name: "Team Quest" }),
		).toBeInTheDocument();
		expect(loadGame).not.toHaveBeenCalled();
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
		renderApp("/", loadGame);

		for (const visit of [1, 2, 3]) {
			await click("Practice");
			expect(openGame).toHaveBeenCalledTimes(visit);
			expect(destroy).toHaveBeenCalledTimes(visit - 1);
			expect(document.querySelectorAll("canvas")).toHaveLength(1);

			await click("Leave");
			expect(destroy).toHaveBeenCalledTimes(visit);
			expect(document.querySelectorAll("canvas")).toHaveLength(0);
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
