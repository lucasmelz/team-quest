import { act, render, screen, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type RoomSession,
	type RoomState,
	createRoomStore,
} from "../online/session/room";
import type { LoadGame, OpenGame } from "./PracticeRoute";
import type { LoadOnlineGame, OpenOnlineGame } from "./RoomRoute";
import { appRoutes } from "./routes";
import { LOADING_DELAY } from "./useLoading";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const wait = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

/** Opens a match in a Room as whoever has a Seat. The bots have some others. */
const openMatch = async ({
	seat = 0,
	bots = [1, 2, 3, 4, 5],
	isHost = true,
	loadOnlineGame,
}: {
	seat?: number;
	bots?: readonly number[];
	isHost?: boolean;
	loadOnlineGame?: LoadOnlineGame;
} = {}) => {
	const store = createRoomStore();
	const openGame = vi.fn<OpenOnlineGame>(() => () => {});
	const session = {
		getState: store.getState,
		subscribe: store.subscribe,
		leave: vi.fn(),
		suspend: vi.fn(),
		host: isHost ? {} : null,
	} as Partial<RoomSession> as RoomSession;
	const router = createMemoryRouter(
		appRoutes({
			loadOnlineGame: loadOnlineGame ?? (async () => openGame),
			openRoom: async () => session,
		}),
		{ initialEntries: ["/room/teamquest-1"] },
	);
	render(<RouterProvider router={router} />);
	await act(async () => {});
	const match: RoomState & { phase: "match" } = {
		phase: "match",
		players: [{ id: 0, name: "", seat }],
		playerId: 0,
		match: 1,
		bots,
		pause: null,
	};
	const set = (changes: Partial<typeof match> = {}) =>
		act(async () => store.set({ ...match, ...changes }));
	await set();
	return { set, game: () => openGame.mock.calls.at(-1)![1] };
};

const bar = () => screen.queryByRole("progressbar", { name: "Loading" });
/** Each row of the guide, such as "Q Charge: Dash and stun an enemy Hero". */
const controls = () =>
	within(screen.getByRole("region", { name: /^You play/ }))
		.getAllByRole("listitem")
		.map((row) => {
			const keys = [...row.querySelectorAll("kbd")].map((key) => key.textContent);
			const name = row.querySelector("strong")?.textContent;
			const about = row.querySelector(".control-about")?.textContent;
			return `${keys.join("")} ${name}: ${about}`;
		});

describe("the loading screen", () => {
	it("shows until the match has drawn something, and then goes at once", async () => {
		const { game } = await openMatch();
		expect(bar()).toBeNull();
		await wait(LOADING_DELAY);
		expect(bar()).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent("Loading art and sounds");

		act(() => game().onProgress(1));
		await wait(60_000);
		expect(bar()).toBeInTheDocument();
		act(() => game().onReady());
		expect(bar()).toBeNull();
	});

	it("also covers the time before the game's code is there", async () => {
		await openMatch({ loadOnlineGame: () => new Promise(() => {}) });
		await wait(LOADING_DELAY);
		expect(bar()).toHaveAttribute("aria-valuenow", "0");
	});

	it("never shows if everything is ready soon, as in a second match", async () => {
		const { set, game } = await openMatch();
		await wait(LOADING_DELAY - 1);
		act(() => game().onReady());
		await wait(10_000);
		expect(bar()).toBeNull();

		// Another match may take longer again.
		await set({ match: 2 });
		await wait(LOADING_DELAY);
		expect(bar()).toBeInTheDocument();
	});

	it("has a bar that never moves backwards", async () => {
		const { game } = await openMatch();
		await wait(LOADING_DELAY);
		for (const [share, percent] of [
			[0.5, 50],
			[0.2, 50],
			[0.628, 62],
			[1, 100],
		] as const) {
			act(() => game().onProgress(share));
			expect(bar()).toHaveAttribute("aria-valuenow", String(percent));
			expect(screen.getByText(`${percent}%`)).toBeInTheDocument();
		}
	});

	it("gives way to the message when the game can't load", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		let fail = () => {};
		await openMatch({
			loadOnlineGame: () =>
				new Promise((_, reject) => {
					fail = () => reject(new Error("offline"));
				}),
		});
		await wait(LOADING_DELAY);
		expect(bar()).toBeInTheDocument();
		await act(async () => fail());
		expect(bar()).toBeNull();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"The game could not load.",
		);
	});

	it("leaves Leave and Mute there, and lies under a pause", async () => {
		const { set } = await openMatch();
		await wait(LOADING_DELAY);
		await set({ pause: "host-away" });
		const inOrder = [
			bar(),
			screen.getByRole("alert"),
			screen.getByRole("link", { name: "Leave" }),
			screen.getByRole("button", { name: "Mute sounds" }),
		];
		inOrder.reduce((below, above) => {
			// Later in the page is further up.
			expect(
				below!.compareDocumentPosition(above!) & Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
			return above;
		});
	});

	it.each([
		[
			0,
			"You play the Blue Knight",
			"Q Charge: Dash and stun an enemy Hero",
			"E Guard: Take 60% less damage",
		],
		[
			4,
			"You play the Red Archer",
			"Q Volley: Shoot five arrows in a fan",
			"E Roll: Dive out of danger",
		],
		[
			2,
			"You play the Blue Mage",
			"Q Fireball: Explodes and hurts a group",
			"E Frost: Hurt and slow enemies near you",
		],
	])("says how to play the Hero of Seat %i", async (seat, title, q, e) => {
		await openMatch({ seat });
		await wait(LOADING_DELAY);
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
		expect(controls()).toEqual([
			"WASD Move: Keep moving to dodge shots",
			"Left click Attack: Aim with the mouse",
			q,
			e,
			"123 Buy gear: In your base, where you heal",
			"Esc Pause: Only while you play alone",
		]);
	});

	it("tells a Guest about the sounds, because only a Host can pause", async () => {
		await openMatch({ seat: 3, isHost: false });
		await wait(LOADING_DELAY);
		expect(controls().at(-1)).toBe("M Mute: Sounds on or off");
		expect(screen.queryByText("Pause")).toBeNull();
	});

	it("shows only the player's own team, with their Hero in front", async () => {
		await openMatch({ seat: 0, bots: [2, 3, 4] });
		await wait(LOADING_DELAY);
		const walkers = [...document.querySelectorAll(".walkers .hero-picture")];
		const art = walkers.map((walker) => walker.innerHTML);
		expect(art).toHaveLength(2);
		expect(art[0]).toContain("brown-robe");
		expect(art[1]).toContain("chainmail");
		for (const html of art) {
			expect(html).toContain("cape/blue");
			expect(html).not.toContain("cape/red");
		}
	});

	it("is there in practice, too, where nobody can pause", async () => {
		const openGame = vi.fn<OpenGame>(() => ({
			restart: () => {},
			destroy: () => {},
		}));
		const loadGame: LoadGame = async () => openGame;
		render(
			<RouterProvider
				router={createMemoryRouter(
					appRoutes({ loadGame, loadOnlineGame: vi.fn(), openRoom: vi.fn() }),
					{ initialEntries: ["/practice"] },
				)}
			/>,
		);
		await wait(LOADING_DELAY);
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
			"You play the Blue Archer",
		);
		expect(controls().at(-1)).toBe("M Mute: Sounds on or off");
		act(() => openGame.mock.calls[0]![1].onReady());
		expect(bar()).toBeNull();
	});
});
