import { describe, expect, it } from "vitest";
import { attackSteps } from "../../sim/simulation";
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
	...changes,
});

const draw = (state: HeroState, gear = defaultGear[state.heroClass], seconds = 0) =>
	layerFrames(poseOf(state, seconds), gear);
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
			"body-legs-male-walk-down",
			"body-torso-male-walk-down",
			"legs-plate-walk-down",
			"feet-plate-walk-down",
			"armour-chainmail-walk-down",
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

		expect(before[4]).toEqual({
			name: "armour-chainmail-walk-down",
			texture: "lpc/armour/chainmail/walk",
			frame: 18 + 4,
		});
		expect(after[4]).toEqual({
			name: "armour-plate-walk-down",
			texture: "lpc/armour/plate/walk",
			frame: 18 + 4,
		});
		expect(after.filter((_, layer) => layer !== 4)).toEqual(
			before.filter((_, layer) => layer !== 4),
		);
	});

	it("has art for every item, whatever its owner is doing", () => {
		for (const heroClass of ["knight", "archer"] as const) {
			const attack = { elapsed: 3, aim: RIGHT };
			for (const [slot, items] of Object.entries(gearOptions[heroClass])) {
				for (const item of items) {
					const gear = { ...defaultGear[heroClass], [slot]: item };
					for (const state of [{}, { moving: true }, { attack }]) {
						const names = namesOf(hero({ heroClass, ...state }), gear);
						expect(names.join()).toContain(`${slot}-${item}-`);
					}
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
			attack: { elapsed: 0, aim: DOWN },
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

	it("play an attack from its first frame to its last", () => {
		const torsoFrame = (elapsed: number) =>
			draw(
				hero({ heroClass: "archer", attack: { elapsed, aim: RIGHT } }),
			).find(({ name }) => name === "body-torso-male-shoot-right")?.frame;
		const steps = attackSteps("archer");

		expect(torsoFrame(0)).toBe(39);
		expect(torsoFrame(steps / 2)).toBe(39 + 6);
		expect(torsoFrame(steps - 0.01)).toBe(39 + 12);
	});

	it("bring the bow to the front only when it is drawn towards the viewer", () => {
		const shooting = (aim: number) =>
			namesOf(hero({ heroClass: "archer", attack: { elapsed: 0, aim } }));

		expect(shooting(DOWN).slice(-2)).toEqual([
			"weapon-bow-shoot-down",
			"arrow-wooden-shoot-down",
		]);
		expect(shooting(RIGHT)[0]).toBe("weapon-bow-shoot-right");
		expect(namesOf(hero({ heroClass: "archer" }))[0]).toBe(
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
