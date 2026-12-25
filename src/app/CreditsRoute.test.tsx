import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import tables from "virtual:credits-tables";
import type { LoadCredits } from "./CreditsRoute";
import { parseCredits } from "./credits/credits";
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

it("shows every file of every table, and the fonts", async () => {
	renderAt("/credits");
	await screen.findByRole("heading", { level: 2, name: "Screens and icons" });
	const shown = new Set(
		[...document.querySelectorAll("details li")].map((item) => item.textContent),
	);
	const paths = Object.entries(tables).flatMap(([path, csv]) =>
		parseCredits(path.replace("/CREDITS.csv", ""), csv).map(
			(credit) => credit.path,
		),
	);
	expect(paths).toContain("assets/ui/start.png");
	expect(paths.filter((path) => !shown.has(path))).toEqual([]);

	expect(
		screen.getByRole("heading", { level: 3, name: "Jersey 10; Jersey 20" }),
	).toBeTruthy();
	expect(screen.getAllByRole("link", { name: "OFL 1.1" })).toHaveLength(2);
});

it("says so when the credits can't load, and still leads back", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	renderAt("/credits", () => Promise.reject(new Error("offline")));
	expect((await screen.findByRole("alert")).textContent).toContain(
		"could not load",
	);
	expect(screen.getByRole("link", { name: "Back to the menu" })).toBeTruthy();
});
