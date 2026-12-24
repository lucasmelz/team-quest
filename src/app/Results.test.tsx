import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
	gold: 0,
	gear: { weapon: 0, armour: 0, boots: 0 },
	deaths: 0,
	damage: 0,
	...changes,
});

const show = (result: MatchResult, heroes: HeroState[] = []) => {
	render(
		<Results result={result} heroes={heroes} playerId={0}>
			<button type="button">Play again</button>
		</Results>,
	);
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
			"Both Cores fell at the same moment. Red had the higher score.",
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
			"The time ran out. Blue had the higher score.",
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

	it("list every Hero's kills, deaths, damage and gear, Blue first", () => {
		show({ end: "time", winner: null, decidedBy: null }, [
			hero({ id: 9, team: "red", heroClass: "knight", deaths: 4 }),
			hero({
				kills: 4,
				deaths: 1,
				damage: 12345.6,
				gear: { weapon: 3, armour: 1, boots: 2 },
			}),
		]);

		const rows = screen.getAllByRole("row").map((row) =>
			Array.from(row.children, (cell) => cell.textContent),
		);
		expect(rows).toEqual([
			["Hero", "Kills", "Deaths", "Damage", "Weapon", "Armour", "Boots"],
			["Blue Archer (you)", "4", "1", "12,346", "3", "1", "2"],
			["Red Knight", "0", "4", "0", "0", "0", "0"],
		]);
	});

	it("list who played each Hero, if there are names", () => {
		render(
			<Results
				result={{ end: "time", winner: null, decidedBy: null }}
				heroes={[hero({ id: 2 }), hero({ id: 5, team: "red" })]}
				playerId={2}
				names={{ 2: "Ana", 5: "Bot" }}
			>
				Next
			</Results>,
		);

		const rows = screen.getAllByRole("row").map((row) =>
			Array.from(row.children, (cell) => cell.textContent).slice(0, 2),
		);
		expect(rows).toEqual([
			["Hero", "Player"],
			["Blue Archer (you)", "Ana"],
			["Red Archer", "Bot"],
		]);
	});

	it("show what comes next, but not to a key that is still held", () => {
		show({ end: "time", winner: null, decidedBy: null });
		const button = screen.getByRole("button", { name: "Play again" });

		expect(button).not.toHaveFocus();
		expect(screen.getByRole("dialog")).toHaveFocus();
	});
});
