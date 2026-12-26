import { act, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testMap, testMatch } from "../../game/input/testMatch";
import { PROBLEM_MS } from "../../game/match/gearTexts";
import { type MatchFrame, createPhoneLink } from "../../game/phoneLink";
import { stun } from "../../sim/effects";
import type { HeroState } from "../../sim/state";
import type { LaneMap } from "../../sim/tiledMap";
import { STEPS_PER_SECOND } from "../../sim/time";
import { showOn } from "../../test/phone";
import { MatchOverlay } from "./MatchOverlay";

beforeEach(() => showOn({ width: 844, height: 390, touch: true }));
afterEach(() => vi.useRealTimers());

const map = testMap() as LaneMap;
const tiled = { width: 60, height: 60, tilewidth: 32, tilesets: [], layers: [] };
const start = testMatch(map, { x: 400, y: 400, heroClass: "knight" }, [
	{ x: 1600, y: 1600 },
]);

type Change = Partial<HeroState> & Partial<Pick<MatchFrame, "isCovered">>;

/** One frame of a match in which the player's Hero is as in `change`. */
const frameOf = ({ isCovered = false, ...change }: Change = {}): MatchFrame => {
	const heroes = start.heroes.map((hero) =>
		hero.id === 0 ? { ...hero, ...change } : hero,
	);
	const [hero] = heroes;
	if (!hero) throw new Error("the Hero is gone");
	const state = { ...start, step: 108 * STEPS_PER_SECOND, heroes };
	return { state, hero, isCovered, map, tiled };
};

const DEAD: Change = {
	health: 0,
	death: { elapsed: 10, duration: 5 * STEPS_PER_SECOND },
};
const STUNNED: Change = { effects: [stun(0.75)] };

const showHud = (change?: Change) => {
	const link = createPhoneLink();
	const onRender = vi.fn();
	render(
		<Profiler id="overlay" onRender={onRender}>
			<MatchOverlay link={link} isBlocked={false} />
		</Profiler>,
	);
	const show = (next?: Change) => act(() => link.frame.set(frameOf(next)));
	if (change) show(change);
	return { link, onRender, show };
};

const message = () => screen.getByRole("status");
const joystick = () => document.querySelector(".joystick");
const hint = () => screen.queryByText("Buy in your base");

describe("the HUD of a phone", () => {
	it("has nothing to say before the match begins", () => {
		showHud();
		expect(screen.queryByRole("status")).toBeNull();
		expect(screen.queryByRole("meter")).toBeNull();
	});

	it("shows health, gold, score, time and minimap", () => {
		showHud({ health: 389.4, gold: 140, deaths: 2 });
		const health = screen.getByRole("meter", { name: "Health" });
		expect(health).toHaveTextContent("390 / 650");
		expect(health).toHaveAttribute("aria-valuenow", "390");
		expect(health).toHaveAttribute("data-team", "blue");
		expect(health.querySelector("span")).toHaveStyle({ width: "60%" });
		expect(screen.getByRole("img", { name: "140 gold" })).toHaveTextContent("140");
		const score = screen.getByRole("group", { name: "Score and time" });
		expect([...score.children].map((part) => part.textContent)).toEqual([
			"0",
			"1:48",
			"2",
		]);
		expect(screen.getByRole("img", { name: "Minimap" })).toHaveStyle({
			width: "140px",
		});
		expect(message()).toBeEmptyDOMElement();
		expect(joystick()).toBeInTheDocument();
	});

	it("says when to go to the base and buy something", () => {
		const { show } = showHud({ gold: 140 });
		expect(hint()).toBeNull();
		show({ gold: 310 });
		expect(hint()).toBeInTheDocument();
		// The gear buttons are there.
		show({ gold: 310, x: 32, y: 32 });
		expect(hint()).toBeNull();
		show({ gold: 310, isCovered: true });
		expect(hint()).toBeNull();
	});

	it("counts down for the dead, and takes the joystick away", () => {
		const { link, show } = showHud({});
		act(() => link.touch.joystick.down(1, { x: 100, y: 300 }));
		show({ ...DEAD, gold: 310 });
		expect(message()).toHaveTextContent(
			/^Respawning in 5Your gold keeps coming in$/,
		);
		expect(joystick()).toBeNull();
		expect(link.touch.joystick.view.get().centre).toBeNull();
		expect(hint()).toBeNull();
		show({});
		expect(message()).toBeEmptyDOMElement();
		expect(joystick()).toBeInTheDocument();
	});

	it("says when the player is stunned, and keeps the joystick", () => {
		showHud(STUNNED);
		expect(message()).toHaveTextContent(/^Stunned$/);
		expect(joystick()).toBeInTheDocument();
	});

	it("only shows the message that matters most", () => {
		const { link, show } = showHud({ ...DEAD, ...STUNNED, isCovered: true });
		act(() =>
			link.gearProblem.show({
				what: "You need 280 more gold",
				more: "for the next boots",
			}),
		);
		expect(message()).toHaveTextContent(/^Respawning in 5/);
		expect(message().children).toHaveLength(1);
		show({ ...STUNNED, isCovered: true });
		expect(message()).toHaveTextContent(/^Stunned$/);
		show({ isCovered: true });
		expect(message()).toHaveTextContent(
			/^A bot is playing for you.Move or attack to take over.$/,
		);
		show({});
		expect(message()).toHaveTextContent(
			/^You need 280 more goldfor the next boots$/,
		);
	});

	it("shows a gear problem for a moment", () => {
		vi.useFakeTimers();
		const { link } = showHud({});
		const tell = (what: string) => act(() => link.gearProblem.show({ what }));
		const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
		tell("You need 280 more gold");
		wait(PROBLEM_MS - 100);
		// The next one has the full time again.
		tell("You have the best boots");
		wait(PROBLEM_MS - 100);
		expect(message()).toHaveTextContent("You have the best boots");
		wait(100);
		expect(message()).toBeEmptyDOMElement();
	});

	it("doesn't render for a frame in which nothing that it says changes", () => {
		const { onRender, show } = showHud({ health: 400 });
		onRender.mockClear();
		for (let step = 0; step < 30; step++) {
			show({ health: 400 - step / 100, x: 400 + step, aim: step });
		}
		expect(onRender).not.toHaveBeenCalled();
		show({ health: 380 });
		expect(onRender).toHaveBeenCalledOnce();
	});
});
