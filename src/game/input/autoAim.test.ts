import { describe, expect, it } from "vitest";
import { balance } from "../../sim/balance";
import type { HeroClass, MatchState } from "../../sim/state";
import { abilityReach, attackReach, createAutoAim } from "./autoAim";
import { minion, testMap, testMatch } from "./testMatch";

const map = testMap();
const ME = { x: 400, y: 400 };

/** The id of whom the player's Hero would attack, or null. */
const attacked = (state: MatchState, on = map) => {
	const [me] = state.heroes;
	if (!me) throw new Error("the Hero is gone");
	const target = createAutoAim(on)(me, state, attackReach(me.heroClass));
	return target && target.fighter.id;
};

const buildingOf = (state: MatchState, kind: "tower" | "core") => {
	const found = state.buildings.find(
		(building) => building.team === "red" && building.kind === kind,
	);
	if (!found) throw new Error(`there is no ${kind}`);
	return found;
};

/** Right below a building, as close as a Knight can stand. */
const below = (state: MatchState, kind: "tower" | "core") => {
	const { x, y, width, height } = buildingOf(state, kind).ground;
	return { x: x + width / 2, y: y + height };
};

describe("auto-aim", () => {
	it.each<HeroClass>(["knight", "archer", "mage"])(
		"reaches as far as a %s",
		(heroClass) => {
			const { range } = balance[heroClass];
			const at = (away: number) =>
				attacked(
					testMatch(map, { ...ME, heroClass }, [{ x: ME.x + away, y: ME.y }]),
				);
			expect(at(range)).toBe(1);
			expect(at(range + 1)).toBeNull();
		},
	);

	it("takes the nearest one, and points at it", () => {
		const state = testMatch(map, { ...ME, heroClass: "archer" }, [
			{ x: ME.x + 200, y: ME.y },
			{ x: ME.x, y: ME.y - 150 },
		]);
		expect(attacked(state)).toBe(2);
		const [me] = state.heroes;
		const target = me && createAutoAim(map)(me, state, { range: 350 });
		expect(target?.angle).toBeCloseTo(-Math.PI / 2);

		const near = minion(9, { x: ME.x - 60, y: ME.y });
		expect(attacked({ ...state, minions: [near] })).toBe(9);
	});

	it("leaves out allies and the dead", () => {
		const state = testMatch(map, { ...ME, heroClass: "archer" }, [
			{ x: ME.x + 50, y: ME.y, team: "blue" },
			{ x: ME.x + 60, y: ME.y },
			{ x: ME.x + 70, y: ME.y },
		]);
		const heroes = state.heroes.map((hero) =>
			hero.id === 2 ? { ...hero, health: 0 } : hero,
		);
		expect(attacked({ ...state, heroes })).toBe(3);
	});

	it("takes only Heroes for a Charge", () => {
		const { distance } = balance.knight.charge;
		const near = minion(9, { x: ME.x - 60, y: ME.y });
		const at = (away: number) => {
			const state = {
				...testMatch(map, { ...ME, heroClass: "knight" }, [
					{ x: ME.x + away, y: ME.y },
				]),
				minions: [near],
			};
			const [me] = state.heroes;
			const target =
				me && createAutoAim(map)(me, state, abilityReach.charge);
			return target ? target.fighter.id : null;
		};
		expect(at(distance)).toBe(1);
		expect(at(distance + 1)).toBeNull();
	});

	it("takes a Tower, and its Core only once the Tower has fallen", () => {
		const empty = testMatch(map, { ...ME, heroClass: "knight" });
		const tower = buildingOf(empty, "tower");
		const core = buildingOf(empty, "core");
		const beside = (kind: "tower" | "core") =>
			testMatch(map, { ...below(empty, kind), heroClass: "knight" });
		expect(attacked(beside("tower"))).toBe(tower.id);
		expect(attacked(beside("core"))).toBeNull();

		const withoutTower = (state: MatchState) => ({
			...state,
			buildings: state.buildings.map((building) =>
				building.id === tower.id ? { ...building, health: 0 } : building,
			),
		});
		expect(attacked(withoutTower(beside("core")))).toBe(core.id);
		expect(attacked(withoutTower(beside("tower")))).toBeNull();
	});

	it("takes nobody behind a wall or a building", () => {
		const enemies = [
			{ x: ME.x + 100, y: ME.y },
			{ x: ME.x, y: ME.y + 200 },
		];
		const archer = { ...ME, heroClass: "archer" } as const;
		expect(attacked(testMatch(map, archer, enemies))).toBe(1);
		// A single tile between the two, at the height of their bodies.
		const walled = testMap([[14, 13]]);
		expect(attacked(testMatch(walled, archer, enemies), walled)).toBe(2);

		const { ground } = buildingOf(testMatch(map, archer), "tower");
		const y = ground.y + ground.height / 2 - 16;
		const besideTower = { x: ground.x - 40, y, heroClass: "archer" } as const;
		const behind = { x: ground.x + ground.width + 40, y };
		const state = testMatch(map, besideTower, [behind]);
		// The ruins still stand in the way.
		const ruined = {
			...state,
			buildings: state.buildings.map((building) => ({
				...building,
				health: building.kind === "tower" ? 0 : building.health,
			})),
		};
		expect(attacked(ruined)).toBeNull();
	});

	it("takes nobody if nobody is there", () => {
		expect(attacked(testMatch(map, { ...ME, heroClass: "mage" }))).toBeNull();
	});
});
