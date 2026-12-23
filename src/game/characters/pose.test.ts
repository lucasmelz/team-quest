import { describe, expect, it } from "vitest";
import { HIT_STEPS, attackSteps } from "../../sim/simulation";
import type { HeroState } from "../../sim/state";
import { defaultGear, gearOptions } from "./gear";
import { facingOf, layerFrames, poseOf } from "./pose";

const RIGHT = 0;
const DOWN = Math.PI / 2;

const hero = (changes: Partial<HeroState> = {}): HeroState => ({
	id: 0,
	team: "blue",
	heroClass: "knight",
	x: 0,
	y: 0,
	moving: false,
	aim: DOWN,
	attack: null,
	dash: null,
	cooldowns: { q: 0, e: 0 },
	effects: [],
	health: 700,
	death: null,
	kills: 0,
	deaths: 0,
	damage: 0,
	...changes,
});

const draw = (state: HeroState, gear = defaultGear[state.heroClass], seconds = 0) =>
	layerFrames(poseOf(state, seconds), gear, state);
const namesOf = (...args: Parameters<typeof draw>) =>
	draw(...args).map(({ name }) => name);

describe("gear", () => {
	const walking = hero({ moving: true });

	it("gives each character the animations of its own items", () => {
		const gold = {
			...defaultGear.knight,
			armour: "gold",
			helmet: "plate",
			weapon: "sword",
		} as const;

		expect(namesOf(walking)).toEqual([
			"cape-behind-blue-walk-down",
			"body-legs-male-walk-down",
			"body-torso-male-walk-down",
			"legs-plate-walk-down",
			"feet-plate-walk-down",
			"armour-chainmail-walk-down",
			"cape-blue-walk-down",
			"head-human-walk-down",
			"beard-brown-walk-down",
			"helmet-chainmail-walk-down",
			"shield-crusader-walk-down",
			"weapon-mace-walk-down",
		]);
		expect(namesOf(walking, gold)).toEqual(
			expect.arrayContaining([
				"armour-gold-walk-down",
				"helmet-plate-walk-down",
				"weapon-sword-walk-down",
			]),
		);
	});

	it("changes in mid-stride without losing step", () => {
		const seconds = 0.45;
		const before = draw(walking, defaultGear.knight, seconds);
		const after = draw(
			walking,
			{ ...defaultGear.knight, armour: "plate" },
			seconds,
		);

		expect(before[5]).toEqual({
			name: "armour-chainmail-walk-down",
			texture: "lpc/armour/chainmail/walk",
			frame: 18 + 4,
		});
		expect(after[5]).toEqual({
			name: "armour-plate-walk-down",
			texture: "lpc/armour/plate/walk",
			frame: 18 + 4,
		});
		expect(after.filter((_, layer) => layer !== 5)).toEqual(
			before.filter((_, layer) => layer !== 5),
		);
	});

	it("has art for every item, whatever its owner is doing", () => {
		for (const heroClass of ["knight", "archer", "mage"] as const) {
			const attack = { elapsed: 3, aim: RIGHT, ability: null };
			const death = { elapsed: 3, duration: 150 };
			for (const [slot, items] of Object.entries(gearOptions[heroClass])) {
				for (const item of items) {
					const gear = { ...defaultGear[heroClass], [slot]: item };
					for (const state of [{}, { moving: true }, { attack }]) {
						const names = namesOf(hero({ heroClass, ...state }), gear);
						expect(names.join()).toContain(`${slot}-${item}-`);
					}
					// Most of the dead drop what they hold, and a falling robe is all armour.
					if (slot === "weapon" || slot === "shield") continue;
					if (item === "brown-robe" && slot === "legs") continue;
					expect(namesOf(hero({ heroClass, death }), gear).join()).toContain(
						`${slot}-${item}-hurt`,
					);
				}
			}
		}
	});
});

describe("poses", () => {
	it("walk on the legs alone during an attack", () => {
		const attacking = hero({
			moving: true,
			aim: RIGHT,
			attack: { elapsed: 0, aim: DOWN, ability: null },
		});

		expect(namesOf(attacking)).toEqual(
			expect.arrayContaining([
				"body-legs-male-walk-right",
				"legs-plate-walk-right",
				"feet-plate-walk-right",
				"body-torso-male-slash-down",
				"weapon-mace-slash-down",
			]),
		);
	});

	/** The frame of one layer at a moment of an attack. */
	const attackFrame = (
		heroClass: HeroState["heroClass"],
		elapsed: number,
		layer: string,
	) =>
		draw(hero({ heroClass, attack: { elapsed, aim: RIGHT, ability: null } })).find(
			({ name }) => name.startsWith(layer),
		)?.frame;

	it("release the arrow when the shot leaves", () => {
		const frame = (elapsed: number) =>
			attackFrame("archer", elapsed, "body-torso");
		const row = 3 * 13;

		expect(frame(0)).toBe(row);
		// Drawn until the last moment before it, then without the arrow.
		expect(frame(HIT_STEPS - 0.01)).toBe(row + 8);
		expect(frame(HIT_STEPS)).toBe(row + 9);
		expect(frame(attackSteps("archer") - 0.01)).toBe(row + 12);
	});

	it("open the arms when the bolt leaves", () => {
		const frame = (elapsed: number) => attackFrame("mage", elapsed, "weapon-staff");
		const row = 3 * 7;

		expect(frame(0)).toBe(row);
		expect(frame(HIT_STEPS - 0.01)).toBe(row + 3);
		expect(frame(HIT_STEPS)).toBe(row + 4);
		expect(frame(attackSteps("mage") - 0.01)).toBe(row);
	});

	it("draw the Mage's own body and clothes in every pose", () => {
		const mage = (changes: Partial<HeroState>) =>
			draw(hero({ heroClass: "mage", ...changes }));
		const standing = mage({ aim: RIGHT });

		expect(standing.map(({ name }) => name)).toEqual([
			"cape-behind-blue-idle-right",
			"weapon-behind-staff-idle-right",
			"body-legs-female-idle-right",
			"body-torso-female-idle-right",
			"feet-brown-boots-idle-right",
			"legs-brown-robe-idle-right",
			"armour-brown-robe-idle-right",
			"cape-blue-idle-right",
			"head-female-idle-right",
			"hair-blonde-idle-right",
			"helmet-brown-hat-idle-right",
			"weapon-staff-idle-right",
		]);
		// The robe has no idle sheet, so it stands still on its first walking frame.
		expect(standing).toContainEqual({
			name: "armour-brown-robe-idle-right",
			texture: "lpc/armour/brown-robe/walk",
			frame: 3 * 9,
		});

		const casting = mage({
			moving: true,
			aim: RIGHT,
			attack: { elapsed: 0, aim: DOWN, ability: null },
		}).map(({ name }) => name);
		expect(casting).toEqual(
			expect.arrayContaining([
				"body-legs-female-walk-right",
				"legs-brown-robe-walk-right",
				"feet-brown-boots-walk-right",
				"body-torso-female-spellcast-down",
				"armour-brown-robe-spellcast-down",
				"hair-blonde-spellcast-down",
				"weapon-staff-spellcast-down",
			]),
		);

		// A falling body and robe are in one piece.
		const dead = mage({ death: { elapsed: 0, duration: 300 } });
		expect(dead.map(({ name }) => name)).toEqual([
			"cape-behind-blue-hurt-down",
			"weapon-behind-staff-hurt-down",
			"body-torso-female-hurt-down",
			"feet-brown-boots-hurt-down",
			"armour-brown-robe-hurt-down",
			"cape-blue-hurt-down",
			"head-female-hurt-down",
			"hair-blonde-hurt-down",
			"helmet-brown-hat-hurt-down",
			"weapon-staff-hurt-down",
		]);
	});

	it("swing the weapon when the hit lands", () => {
		const frame = (elapsed: number) => attackFrame("knight", elapsed, "weapon");
		const row = 3 * 6;

		expect(frame(0)).toBe(row);
		expect(frame(HIT_STEPS - 0.01)).toBe(row + 3);
		expect(frame(HIT_STEPS)).toBe(row + 4);
		expect(frame(attackSteps("knight") / 2)).toBe(row + 5);
	});

	it("keep the weapon in sight through the whole swing, in any direction", () => {
		for (const weapon of gearOptions.knight.weapon) {
			const gear = { ...defaultGear.knight, weapon };
			const names = namesOf(hero({ attack: { elapsed: 12, aim: RIGHT, ability: null } }), gear);

			expect(names).toContain(`weapon-${weapon}-slash-right`);
			expect(names).toContain(`weapon-behind-${weapon}-slash-right`);
		}
	});

	it("give the head, beard and helmet their own frames for shooting", () => {
		const shooting = hero({
			heroClass: "archer",
			attack: { elapsed: 0, aim: DOWN, ability: null },
		});

		expect(namesOf(shooting)).toEqual(
			expect.arrayContaining([
				"head-human-shoot-down",
				"beard-brown-shoot-down",
				"helmet-morion-shoot-down",
			]),
		);
	});

	it("fall over in death, then lie still", () => {
		const dead = (elapsed: number) =>
			draw(hero({ team: "red", aim: RIGHT, death: { elapsed, duration: 300 } }));

		expect(dead(0).map(({ name }) => name)).toEqual([
			"cape-behind-red-hurt-down",
			"body-torso-male-hurt-down",
			"legs-plate-hurt-down",
			"feet-plate-hurt-down",
			"armour-chainmail-hurt-down",
			"cape-red-hurt-down",
			"head-human-hurt-down",
			"beard-brown-hurt-down",
			"helmet-chainmail-hurt-down",
		]);
		expect(new Set(dead(0).map(({ frame }) => frame))).toEqual(new Set([0]));
		expect(new Set(dead(200).map(({ frame }) => frame))).toEqual(new Set([5]));
	});

	it("show the team's cape in everything a Hero does", () => {
		for (const heroClass of ["knight", "archer", "mage"] as const) {
			for (const team of ["blue", "red"] as const) {
				for (const state of [
					{},
					{ moving: true },
					{ attack: { elapsed: 3, aim: RIGHT, ability: null } },
					{ death: { elapsed: 3, duration: 300 } },
				]) {
					const names = namesOf(hero({ heroClass, team, ...state })).join();
					expect(names).toContain(`cape-${team}-`);
					expect(names).toContain(`cape-behind-${team}-`);
				}
			}
		}
	});

	it("bring the bow to the front only when it is drawn towards the viewer", () => {
		const shooting = (aim: number) =>
			namesOf(hero({ heroClass: "archer", attack: { elapsed: 0, aim, ability: null } }));

		expect(shooting(DOWN).slice(-2)).toEqual([
			"weapon-bow-shoot-down",
			"arrow-wooden-shoot-down",
		]);
		// Only the cape is further back.
		expect(shooting(RIGHT)[1]).toBe("weapon-bow-shoot-right");
		expect(namesOf(hero({ heroClass: "archer" }))[1]).toBe(
			"weapon-bow-idle-down",
		);
	});

	it("face the way that is nearest to the aim", () => {
		const facings = [0, 40, 50, 130, 140, 180, -130, -90, -40].map((angle) =>
			facingOf((angle * Math.PI) / 180),
		);

		expect(facings.join(" ")).toBe(
			"right right down down left left up up right",
		);
	});
});
