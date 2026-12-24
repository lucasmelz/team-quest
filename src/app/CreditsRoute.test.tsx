import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { LoadCredits } from "./CreditsRoute";
import { appRoutes } from "./routes";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

const renderAt = (path: string, loadCredits?: LoadCredits) =>
	render(
		<RouterProvider
			router={createMemoryRouter(
				appRoutes({
					loadOnlineGame: vi.fn(),
					openRoom: vi.fn(),
					...(loadCredits && { loadCredits }),
				}),
				{ initialEntries: [path] },
			)}
		/>,
	);

it("opens from the start menu and leads back to it", async () => {
	renderAt("/");
	fireEvent.click(screen.getByRole("link", { name: "Credits" }));
	expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Credits");
	const [back] = await screen.findAllByRole("link", {
		name: "Back to the menu",
	});
	fireEvent.click(back!);
	expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
});

it("lists the credits that ship, with links that open safely", async () => {
	renderAt("/credits");
	expect(
		await screen.findByRole("heading", { level: 2, name: "LPC forest" }),
	).toBeTruthy();
	expect(screen.getByText("assets/lpc/head/walk.png")).toBeTruthy();
	expect(
		screen.getAllByRole("link", { name: "CC-BY-SA 3.0" })[0]?.getAttribute("href"),
	).toBe("https://creativecommons.org/licenses/by-sa/3.0/");
	for (const link of screen.getAllByRole("link")) {
		expect(link.textContent).not.toBe("");
		if (link.textContent === "Back to the menu") continue;
		expect(link.getAttribute("rel")).toBe("noopener noreferrer");
	}
});

it("says so when the credits can't load, and still leads back", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	renderAt("/credits", () => Promise.reject(new Error("offline")));
	expect((await screen.findByRole("alert")).textContent).toContain(
		"could not load",
	);
	expect(screen.getByRole("link", { name: "Back to the menu" })).toBeTruthy();
});
