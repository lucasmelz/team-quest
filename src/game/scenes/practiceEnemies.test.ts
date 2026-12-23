import { describe, expect, it } from "vitest";
import {
	STEPS_PER_SECOND,
	createSimulation,
	maxHealth,
} from "../../sim/simulation";
import type {
	HeroClass,
	HeroInput,
	MatchEvent,
	MatchState,
} from "../../sim/state";
import { placeholderTeams as teams } from "./placeholderTeams";
import { enemyInputs, placeEnemies } from "./practiceEnemies";

const PLAYER = 0;
const grid = {
	width: 50,
	height: 30,
	tileSize: 32,
	solid: Array.from({ length: 50 * 30 }, () => false),
};
const simulation = createSimulation({ grid, teams });

/** Plays the practice match from the player's spawn, for some seconds. */
const practise = (
	heroClass: HeroClass,
	seconds: number,
	play: (player: { x: number; y: number }, step: number) => Partial<HeroInput>,
) => {
	const spawn = teams.blue.spawns[0] ?? { x: 0, y: 0 };
	let state = simulation.start({
		seed: 1,
		heroes: [
			{ id: PLAYER, heroClass, team: "blue", ...spawn },
			...placeEnemies(teams),
		],
	});
	const events: MatchEvent[] = [];
	const playerOf = () => {
		const player = state.heroes.find(({ id }) => id === PLAYER);
		if (!player) throw new Error("the player is gone");
		return player;
	};
	for (let step = 0; step < seconds * STEPS_PER_SECOND; step++) {
		const input: HeroInput = {
			moveX: 0,
			moveY: 0,
			aim: 0,
			buttons: { attack: false },
			...play(playerOf(), step),
		};
		const result = simulation.step(state, {
			...enemyInputs(state, teams),
			[PLAYER]: input,
		});
		state = result.state;
		events.push(...result.events);
	}
	return { state, events, player: playerOf() };
};

describe("practice enemies", () => {
	it("leave the player alone in base", () => {
		const { events } = practise("archer", 20, () => ({}));

		expect(events.map(({ type }) => type)).not.toContain("hero-hit");
	});

	it("kill a player who stands in front of them, who respawns in base", () => {
		const { player, events } = practise("archer", 20, ({ x }) => ({
			moveX: x < 450 ? 1 : 0,
		}));
		const deaths = events.filter((event) => event.type === "hero-died");

		expect(deaths).toMatchObject([{ heroId: PLAYER }]);
		expect(events).toContainEqual({ type: "hero-respawned", heroId: PLAYER });
		expect(player.health).toBeGreaterThan(0);
	});

	it.each(["knight", "archer"] as const)("can be killed as the %s", (heroClass) => {
		// The one that stands still, from right below it.
		const target = placeEnemies(teams)[0];
		if (!target) throw new Error("there are no enemies");
		const { events } = practise(heroClass, 25, ({ x, y }) => ({
			moveX: x < target.x - 3 ? 1 : 0,
			moveY: y > target.y + 40 ? -1 : 0,
			aim: Math.atan2(target.y - y, target.x - x),
			buttons: { attack: true },
		}));

		expect(events).toContainEqual({
			type: "hero-died",
			heroId: target.id,
			killerId: PLAYER,
		});
	});

	it("walk back to their posts after a respawn", () => {
		const start = simulation.start({ seed: 1, heroes: placeEnemies(teams) });
		let state: MatchState = {
			...start,
			heroes: start.heroes.map((hero, index) => ({
				...hero,
				...teams.red.spawns[index],
			})),
		};
		// Just before the one that walks leaves its first post again.
		for (let step = 0; step < 13.9 * STEPS_PER_SECOND; step++) {
			state = simulation.step(state, enemyInputs(state, teams)).state;
		}

		for (const [index, { x, y }] of placeEnemies(teams).entries()) {
			const hero = state.heroes[index];
			expect(Math.abs((hero?.x ?? 0) - x)).toBeLessThan(6);
			expect(Math.abs((hero?.y ?? 0) - y)).toBeLessThan(6);
			expect(hero?.health).toBe(maxHealth(hero?.heroClass ?? "knight"));
		}
	});
});
