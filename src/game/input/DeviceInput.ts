import * as Phaser from "phaser";
import { ABILITY_KEYS } from "../../sim/abilities";
import { GEAR_SLOTS } from "../../sim/gear";
import type { AbilityKey, GearSlot, HeroInput } from "../../sim/state";
import type { HeroControls } from "./HeroControls";
import { GEAR_KEYS } from "./gearKeys";

const KEYS = {
	left: ["A", "LEFT"],
	right: ["D", "RIGHT"],
	up: ["W", "UP"],
	down: ["S", "DOWN"],
};
type Direction = keyof typeof KEYS;

const DOWN = Math.PI / 2;

/**
 * Turns the keyboard and mouse into a Hero's input. Nothing else in the match
 * reads them.
 */
export class DeviceInput implements HeroControls {
	private readonly scene: Phaser.Scene;
	private readonly keys: Record<Direction, Phaser.Input.Keyboard.Key[]>;
	private readonly directionsPressed = new Set<Direction>();
	private readonly attackKey: Phaser.Input.Keyboard.Key | undefined;
	private attackPressed = false;
	private readonly abilityKeys = new Map<AbilityKey, Phaser.Input.Keyboard.Key>();
	private readonly abilitiesPressed = new Set<AbilityKey>();
	/** One for each press, because a held key buys only once. */
	private readonly purchases: GearSlot[] = [];

	constructor(scene: Phaser.Scene) {
		this.scene = scene;
		const { keyboard } = scene.input;
		const keysFor = (direction: Direction) =>
			(keyboard ? KEYS[direction] : []).flatMap((name) => {
				const key = keyboard?.addKey(name);
				key?.on(Phaser.Input.Keyboard.Events.DOWN, () =>
					this.directionsPressed.add(direction),
				);
				return key ?? [];
			});
		this.keys = {
			left: keysFor("left"),
			right: keysFor("right"),
			up: keysFor("up"),
			down: keysFor("down"),
		};

		const pressAttack = () => {
			this.attackPressed = true;
		};
		scene.input.on(
			Phaser.Input.Events.POINTER_DOWN,
			(pointer: Phaser.Input.Pointer) => {
				if (pointer.leftButtonDown()) pressAttack();
			},
		);
		this.attackKey = keyboard?.addKey("SPACE");
		this.attackKey?.on(Phaser.Input.Keyboard.Events.DOWN, pressAttack);

		for (const name of ABILITY_KEYS) {
			const key = keyboard?.addKey(name.toUpperCase());
			if (!key) continue;
			this.abilityKeys.set(name, key);
			key.on(Phaser.Input.Keyboard.Events.DOWN, () =>
				this.abilitiesPressed.add(name),
			);
		}
		for (const slot of GEAR_SLOTS) {
			keyboard
				?.addKey(GEAR_KEYS[slot].code)
				.on(Phaser.Input.Keyboard.Events.DOWN, () => this.purchases.push(slot));
		}
	}

	/**
	 * The input for one step, aimed from where the Hero is on the screen. Holding
	 * the button keeps attacking, and a press shorter than a step still counts.
	 * All other keys work the same way.
	 */
	read(hero: { x: number; y: number }): HeroInput {
		const attack =
			this.attackPressed ||
			this.scene.input.activePointer.leftButtonDown() ||
			this.attackKey?.isDown === true;
		this.attackPressed = false;
		const uses = (name: AbilityKey) =>
			this.abilitiesPressed.has(name) ||
			this.abilityKeys.get(name)?.isDown === true;
		const abilities = { q: uses("q"), e: uses("e") };
		this.abilitiesPressed.clear();
		const moveX = this.isDown("left") ? -1 : this.isDown("right") ? 1 : 0;
		const moveY = this.isDown("up") ? -1 : this.isDown("down") ? 1 : 0;
		this.directionsPressed.clear();
		return {
			moveX,
			moveY,
			aim: this.aimFrom(hero),
			buttons: { attack, ...abilities },
			buy: this.purchases.shift(),
		};
	}

	private isDown(direction: Direction) {
		return (
			this.directionsPressed.has(direction) ||
			this.keys[direction].some((key) => key.isDown)
		);
	}

	private aimFrom({ x, y }: { x: number; y: number }) {
		const pointer = this.scene.input.activePointer;
		// Until the mouse moves over the game, nobody knows where it is.
		if (pointer.moveTime === 0 && pointer.downTime === 0) return DOWN;
		const target = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
		return Math.atan2(target.y - y, target.x - x);
	}
}
