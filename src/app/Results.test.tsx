import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { HeroState, MatchResult } from "../sim/state";
import { Results } from "./Results";

const hero = (changes: Partial<HeroState>): HeroState => ({
	id: 0,
	team: "blue",
	heroClass: "archer",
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
	kills: 0,
	deaths: 0,
	damage: 0,
	...changes,
});

const show = (result: MatchResult, heroes: HeroState[] = []) => {
	const onPlayAgain = vi.fn();
	render(
		<Results
			result={result}
			heroes={heroes}
			playerId={0}
			onPlayAgain={onPlayAgain}
		/>,
	);
	return { onPlayAgain };
};

describe("results", () => {
	it.each<[MatchResult, string, string]>([
		[
			{ end: "core", winner: "blue", decidedBy: "core-health" },
			"Blue wins!",
			"Blue destroyed the Red Core.",
		],
		[
			{ end: "core", winner: "red", decidedBy: "kills" },
			"Red wins!",
			"Both Cores fell at the same moment. Red had more kills.",
		],
		[
			{ end: "core", winner: null, decidedBy: null },
			"It's a draw",
			"Both Cores fell at the same moment. The teams were level on everything.",
		],
		[
			{ end: "time", winner: "red", decidedBy: "core-health" },
			"Red wins!",
			"The time ran out. Red had the healthier Core.",
		],
		[
			{ end: "time", winner: "blue", decidedBy: "tower-health" },
			"Blue wins!",
			"The time ran out. Blue had the healthier Tower.",
		],
		[
			{ end: "time", winner: "blue", decidedBy: "kills" },
			"Blue wins!",
			"The time ran out. Blue had more kills.",
		],
		[
			{ end: "time", winner: null, decidedBy: null },
			"It's a draw",
			"The time ran out. The teams were level on everything.",
		],
	])("say who won and why: %o", (result, title, reason) => {
		show(result);

		expect(screen.getByRole("heading")).toHaveTextContent(title);
		expect(screen.getByRole("dialog", { name: title })).toHaveAccessibleDescription(
			reason,
		);
	});

	it("list every Hero's kills, deaths and damage, Blue first", () => {
		show({ end: "time", winner: null, decidedBy: null }, [
			hero({ id: 9, team: "red", heroClass: "knight", deaths: 4 }),
			hero({ kills: 4, deaths: 1, damage: 12345.6 }),
		]);

		const rows = screen.getAllByRole("row").map((row) =>
			Array.from(row.children, (cell) => cell.textContent),
		);
		expect(rows).toEqual([
			["Hero", "Kills", "Deaths", "Damage"],
			["Blue Archer (you)", "4", "1", "12,346"],
			["Red Knight", "0", "4", "0"],
		]);
	});

	it("lead to another match, but not by a key that is still held", () => {
		const { onPlayAgain } = show({ end: "time", winner: null, decidedBy: null });
		const button = screen.getByRole("button", { name: "Play again" });

		expect(button).not.toHaveFocus();
		expect(screen.getByRole("dialog")).toHaveFocus();
		fireEvent.click(button);
		expect(onPlayAgain).toHaveBeenCalledOnce();
	});
});
