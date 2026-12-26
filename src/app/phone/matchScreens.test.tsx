import { act, render, screen, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	NAME_LENGTH,
	type RoomSession,
	createRoomStore,
} from "../../online/session/room";
import { SEATS } from "../../sim/seats";
import type { HeroState } from "../../sim/state";
import { showOn } from "../../test/phone";
import type { OpenOnlineGame } from "../RoomRoute";
import { appRoutes } from "../routes";
import { LOADING_DELAY } from "../useLoading";

beforeEach(() => {
	vi.useFakeTimers();
	showOn({ width: 844, height: 390, touch: true });
});

afterEach(() => {
	vi.useRealTimers();
});

const longName = "Maximilian Bauer".padEnd(NAME_LENGTH, "!");

/** Opens a match in a Room, with a friend as the Red Mage and bots as the rest. */
const openMatch = async (seat: number, isHost: boolean) => {
	const store = createRoomStore();
	const openGame = vi.fn<OpenOnlineGame>(() => () => {});
	const endMatch = vi.fn();
	const session = {
		getState: store.getState,
		subscribe: store.subscribe,
		leave: vi.fn(),
		suspend: vi.fn(),
		host: isHost ? { endMatch } : null,
	} as unknown as RoomSession;
	const router = createMemoryRouter(
		appRoutes({
			loadOnlineGame: async () => openGame,
			openRoom: async () => session,
		}),
		{ initialEntries: ["/room/teamquest-1"] },
	);
	render(<RouterProvider router={router} />);
	await act(async () => {});
	const taken = [seat, 5];
	await act(async () =>
		store.set({
			phase: "match",
			players: [
				{ id: 0, name: "Ana", seat },
				{ id: 1, name: longName, seat: 5 },
			],
			playerId: 0,
			match: 1,
			bots: SEATS.map(({ id }) => id).filter((id) => !taken.includes(id)),
			pause: null,
		}),
	);
	return { game: openGame.mock.calls[0]![1], endMatch };
};

const pass = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

const bar = () => screen.queryByRole("progressbar", { name: "Loading" });

/** Each card: its name, what it says, and the file of its icon. */
const cards = () =>
	within(screen.getByRole("region", { name: /^You play/ }))
		.getAllByRole("listitem")
		.map((card) => [
			card.querySelector("strong")?.textContent,
			card.querySelector(".control-about")?.textContent,
			card.querySelector("img")?.getAttribute("src"),
		]);

const AIM = "Tap to aim at the nearest, or drag and let go.";
const classes = [
	{
		seat: 0,
		title: "You play the Blue Knight",
		weapon: "assets/ui/gear/weapon-mace.png",
		abilities: [
			["Charge", `Dash and stun a Hero. ${AIM}`, "assets/ui/ability/charge.png"],
			[
				"Guard",
				"Tap to take 60% less damage for 3 seconds.",
				"assets/ui/ability/guard.png",
			],
		],
	},
	{
		seat: 4,
		title: "You play the Red Archer",
		weapon: "assets/ui/gear/weapon-normal-bow.png",
		abilities: [
			["Volley", `Five arrows in a fan. ${AIM}`, "assets/ui/ability/volley.png"],
			[
				"Roll",
				"Tap to dive out of danger, the way you walk.",
				"assets/ui/ability/roll.png",
			],
		],
	},
	{
		seat: 2,
		title: "You play the Blue Mage",
		weapon: "assets/ui/gear/weapon-staff.png",
		abilities: [
			["Fireball", `Hurts a group. ${AIM}`, "assets/ui/ability/fireball.png"],
			[
				"Frost",
				"Tap to hurt and slow the enemies near you.",
				"assets/ui/ability/frost.png",
			],
		],
	},
];
const everyone = classes.flatMap((each) => [
	{ ...each, isHost: true, who: "Host" },
	{ ...each, isHost: false, who: "Guest" },
]);

describe("the loading screen on a phone", () => {
	it.each(everyone)(
		"shows a $who the touch controls: $title",
		async ({ seat, isHost, title, weapon, abilities }) => {
			await openMatch(seat, isHost);
			await pass(LOADING_DELAY);
			expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
			expect(cards()).toEqual([
				[
					"Move",
					"Put your left thumb down anywhere on the left, then drag.",
					undefined,
				],
				[
					"Attack",
					"Hold to keep attacking the nearest enemy. Drag to aim.",
					weapon,
				],
				...abilities,
			]);
			expect(document.querySelector("kbd")).toBeNull();
			expect(document.body).not.toHaveTextContent(/click|mouse|key|esc\b/i);
		},
	);

	it("shows and goes as on a computer", async () => {
		const { game } = await openMatch(0, true);
		await pass(LOADING_DELAY - 1);
		expect(bar()).toBeNull();
		await pass(1);
		act(() => game.onProgress(0.628));
		expect(bar()).toHaveAttribute("aria-valuenow", "62");
		act(() => game.onReady());
		expect(bar()).toBeNull();
	});
});

const heroes = SEATS.map(
	(seat): HeroState => ({
		...seat,
		x: 0,
		y: 0,
		moving: false,
		aim: 0,
		attack: null,
		dash: null,
		cooldowns: { q: 0, e: 0 },
		effects: [],
		health: 450,
		death: null,
		kills: seat.id + 1,
		gold: 0,
		gear: { weapon: 1, armour: 0, boots: 3 },
		deaths: 2,
		damage: 1234.5 * (seat.id + 1),
	}),
);

const rowsOf = (table: HTMLElement) =>
	within(table)
		.getAllByRole("row")
		.map((row) =>
			Array.from(row.children, ({ textContent }) => textContent?.trim()),
		);

describe("the results on a phone", () => {
	it.each(everyone)(
		"have a table for each team, for a $who with Seat $seat",
		async ({ seat, isHost }) => {
			const { game, endMatch } = await openMatch(seat, isHost);
			act(() => {
				game.onReady();
				game.onEnded({
					result: { end: "core", winner: "red", decidedBy: "core-health" },
					heroes,
					playerId: seat,
				});
			});

			const dialog = screen.getByRole("dialog", { name: "Red wins!" });
			expect(dialog).toHaveAccessibleDescription("Red destroyed the Blue Core.");
			expect(dialog).toHaveFocus();
			const names = SEATS.map(({ id }) =>
				id === seat ? "You" : id === 5 ? longName : "Bot",
			);
			const [blue, red] = within(dialog).getAllByRole("table").map(rowsOf);
			expect(blue).toEqual([
				["Blue team", "Kills", "Deaths", "Damage", "Gear"],
				[`Knight ${names[0]}`, "1", "2", "1,235", ""],
				[`Archer ${names[1]}`, "2", "2", "2,469", ""],
				[`Mage ${names[2]}`, "3", "2", "3,704", ""],
			]);
			expect(red).toEqual([
				["Red team", "Kills", "Deaths", "Damage", "Gear"],
				[`Knight ${names[3]}`, "4", "2", "4,938", ""],
				[`Archer ${names[4]}`, "5", "2", "6,173", ""],
				[`Mage ${names[5]}`, "6", "2", "7,407", ""],
			]);
			const own = dialog.querySelectorAll<HTMLElement>("[data-own]");
			expect(own).toHaveLength(1);
			expect(own[0]).toHaveTextContent("You");
			expect(
				within(own[0]!)
					.getAllByRole("img")
					.map((picture) => picture.getAttribute("aria-label")),
			).toEqual(["Weapon tier 1", "Armour tier 0", "Boots tier 3"]);
			expect(own[0]!.querySelectorAll("[data-bought]")).toHaveLength(4);

			const back = within(dialog).queryByRole("button", {
				name: "Back to the lobby",
			});
			const waiting = "The Host can now take everyone back to the lobby.";
			if (isHost) {
				act(() => back!.click());
				expect(endMatch).toHaveBeenCalledOnce();
				expect(dialog).not.toHaveTextContent(waiting);
			} else {
				expect(back).toBeNull();
				expect(dialog).toHaveTextContent(waiting);
			}
		},
	);
});
