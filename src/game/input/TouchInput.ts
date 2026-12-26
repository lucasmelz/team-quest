import type { MatchMap } from "../../sim/simulation";
import type {
	GearSlot,
	HeroInput,
	HeroState,
	MatchState,
} from "../../sim/state";
import { DragButton, handAim } from "./DragButton";
import type { HeroControls } from "./HeroControls";
import { Joystick } from "./Joystick";
import {
	type AutoAim,
	type Target,
	attackReach,
	createAutoAim,
} from "./autoAim";

/**
 * For how many more inputs the aim of a press stays. If the Host skips an input,
 * its buttons count with the aim of the next one (see `inputs.ts`), and a thumb
 * is gone by then. A mouse stays where it is.
 */
export const KEEPS_AIM = 5;

/** What shows on the ground where the player aims. */
export type AimMarker = { kind: "attack"; angle: number };

/** How the player aims now, for drawing. */
export type Aiming = {
	/** Whom auto-aim has chosen. */
	target: Target | null;
	marker: AimMarker | null;
};

const NOT_AIMING: Aiming = { target: null, marker: null };

/**
 * Turns touches into a Hero's input. It takes the place of `DeviceInput` on
 * phones, where the page puts the joystick and the buttons over the game.
 */
export class TouchInput implements HeroControls {
	readonly joystick = new Joystick();
	readonly attack = new DragButton({
		down: () => {
			this.tap = { aim: null };
		},
		up: (drag) => {
			// A flick can be over before a step has seen where it went.
			if (this.tap) this.tap.aim = handAim(drag);
		},
	});
	/** An attack that no step has seen yet, so that a short one still counts. */
	private tap: { aim: number | null } | null = null;
	/** Where the Hero looks: where it walked or attacked last. */
	private facing: number | null = null;
	/** The aim of the last press, and how many more inputs have it. */
	private kept = { aim: 0, inputs: 0 };
	private readonly purchases: GearSlot[] = [];
	private wasDead = false;
	private autoAim: AutoAim | null = null;

	/** Tells auto-aim where the walls are, before the match begins. */
	useMap(map: Pick<MatchMap, "grid" | "buildings">) {
		this.autoAim = createAutoAim(map);
	}

	/**
	 * Lets go of every touch, and nothing comes of an aim. The thumbs have to come
	 * down again before anything else happens.
	 */
	readonly letGo = () => {
		this.joystick.letGo();
		this.attack.letGo();
	};

	/** Buys the next tier for a slot, with the next input. */
	buy(slot: GearSlot) {
		this.purchases.push(slot);
	}

	read(hero: HeroState, state: MatchState): HeroInput {
		const isDead = hero.death !== null;
		if (isDead && !this.wasDead) this.letGo();
		this.wasDead = isDead;

		const { moveX, moveY } = this.joystick.view.get();
		const isWalking = moveX !== 0 || moveY !== 0;
		if (isWalking) this.facing = Math.atan2(moveY, moveX);
		this.facing ??= hero.aim;

		const drag = this.attack.view.get();
		const attack = drag !== null || this.tap !== null;
		if (attack) {
			const byHand = drag ? handAim(drag) : (this.tap?.aim ?? null);
			this.keepAim(byHand ?? this.attackTarget(hero, state)?.angle ?? this.facing);
		}
		this.tap = null;

		const aim = this.nextAim(this.facing);
		// Whoever stands goes on looking at what they attacked.
		if (!isWalking) this.facing = aim;
		return {
			moveX,
			moveY,
			aim,
			buttons: { attack, q: false, e: false },
			buy: this.purchases.shift(),
		};
	}

	/** Asked before every frame, for what to draw around the Hero. */
	aiming(hero: HeroState, state: MatchState): Aiming {
		if (hero.death) return NOT_AIMING;
		const drag = this.attack.view.get();
		const angle = drag && handAim(drag);
		return angle === null
			? { target: this.attackTarget(hero, state), marker: null }
			: { target: null, marker: { kind: "attack", angle } };
	}

	private attackTarget(hero: HeroState, state: MatchState) {
		return this.autoAim?.(hero, state, attackReach(hero.heroClass)) ?? null;
	}

	/** Aims the next input, and those right after it, whatever happens. */
	private keepAim(aim: number) {
		this.kept = { aim, inputs: 1 + KEEPS_AIM };
	}

	private nextAim(otherwise: number) {
		if (this.kept.inputs === 0) return otherwise;
		this.kept.inputs--;
		return this.kept.aim;
	}
}
