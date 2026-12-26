import { ABILITY_KEYS, abilitiesOf } from "../../sim/abilities";
import type { MatchMap } from "../../sim/simulation";
import type {
	AbilityKey,
	GearSlot,
	HeroInput,
	HeroState,
	MatchState,
} from "../../sim/state";
import { STEPS_PER_SECOND } from "../../sim/time";
import type { Point } from "../../sim/tileGrid";
import { isHelpless } from "../isHelpless";
import { DragButton, handAim } from "./DragButton";
import type { HeroControls } from "./HeroControls";
import { Joystick } from "./Joystick";
import { KeptAim } from "./KeptAim";
import {
	type AimedAbility,
	type AutoAim,
	type Target,
	abilityReach,
	attackReach,
	createAutoAim,
	isAimed,
} from "./autoAim";

/** For how long the circle of a Frost shows. */
const FROST_SHOWS = STEPS_PER_SECOND / 2;

/** What shows on the ground where the player aims. */
export type AimMarker =
	/** Only while the player aims by hand. */
	| { kind: "attack"; angle: number }
	/** `byHand` is false if auto-aim chose the angle. */
	| { kind: AimedAbility; angle: number; byHand: boolean }
	/** It has already happened, so it stays where the Hero was. */
	| { kind: "frost"; at: Point };

/** How the player aims now, for drawing. */
export type Aiming = {
	/** Whom auto-aim has chosen. */
	target: Target | null;
	marker: AimMarker | null;
};

const NOT_AIMING: Aiming = { target: null, marker: null };

/** A press that no step has seen yet, and where the thumb aimed, if it did. */
type Press = { byHand: number | null };

/**
 * Turns touches into a Hero's input. It takes the place of `DeviceInput` on
 * phones, where the page puts the joystick and the buttons over the game.
 */
export class TouchInput implements HeroControls {
	readonly joystick = new Joystick();
	readonly attack = new DragButton({
		down: () => {
			this.tap = { byHand: null };
		},
		up: (drag) => {
			// A flick can be over before a step has seen where it went.
			if (this.tap) this.tap.byHand = handAim(drag);
		},
	});
	readonly abilities: Record<AbilityKey, DragButton> = {
		q: this.createAbility("q"),
		e: this.createAbility("e"),
	};
	/** An attack that no step has seen yet, so that a short one still counts. */
	private tap: Press | null = null;
	/** Each counts for one input. If it stayed, it would use the ability again. */
	private readonly fired: Record<AbilityKey, Press | null> = {
		q: null,
		e: null,
	};
	/** The player's Hero as it was on the screen last. */
	private hero: HeroState | null = null;
	/** Where the Hero looks: where it walked or attacked last. */
	private facing: number | null = null;
	/**
	 * An input has only one aim. That of an ability comes first, because Attack
	 * goes on and an ability doesn't.
	 */
	private readonly abilityAim = new KeptAim();
	private readonly attackAim = new KeptAim();
	private frost: { at: Point; step: number } | null = null;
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
		this.letGoOfAbilities();
	};

	/** Buys the next tier for a slot, with the next input. */
	buy(slot: GearSlot) {
		this.purchases.push(slot);
	}

	read(hero: HeroState, state: MatchState): HeroInput {
		this.hero = hero;
		const isDead = hero.death !== null;
		if (isDead && !this.wasDead) this.letGo();
		this.wasDead = isDead;
		// A stun ends the aim of an ability. The other touches go on after it.
		if (isHelpless(hero)) this.letGoOfAbilities();

		const { moveX, moveY } = this.joystick.view.get();
		const isWalking = moveX !== 0 || moveY !== 0;
		if (isWalking) this.facing = Math.atan2(moveY, moveX);
		this.facing ??= hero.aim;

		const drag = this.attack.view.get();
		const attack = drag !== null || this.tap !== null;
		if (attack) {
			const byHand = drag ? handAim(drag) : (this.tap?.byHand ?? null);
			this.attackAim.keep(
				byHand ?? this.attackTarget(hero, state)?.angle ?? this.facing,
			);
		}
		this.tap = null;
		const q = this.useAbility("q", hero, state, isWalking);
		const e = this.useAbility("e", hero, state, isWalking);

		// Both have to count this input, also when only one of them is needed.
		const [abilityAim, attackAim] = [
			this.abilityAim.take(),
			this.attackAim.take(),
		];
		const aim = abilityAim ?? attackAim ?? this.facing;
		// Whoever stands goes on looking at what they attacked.
		if (!isWalking) this.facing = aim;
		return {
			moveX,
			moveY,
			aim,
			buttons: { attack, q, e },
			buy: this.purchases.shift(),
		};
	}

	/** Asked before every frame, for what to draw around the Hero. */
	aiming(hero: HeroState, state: MatchState): Aiming {
		this.hero = hero;
		if (isHelpless(hero) || state.result) return NOT_AIMING;
		for (const key of ABILITY_KEYS) {
			const ability = abilitiesOf[hero.heroClass][key];
			const drag = this.abilities[key].view.get();
			if (!drag || !isAimed(ability)) continue;
			// Nothing comes of it if the thumb lifts now.
			if (drag.stage === "back") return NOT_AIMING;
			const byHand = handAim(drag);
			const target =
				byHand === null ? this.abilityTarget(ability, hero, state) : null;
			const angle = byHand ?? target?.angle ?? this.facing ?? hero.aim;
			const marker = { kind: ability, angle, byHand: byHand !== null };
			return { target, marker };
		}

		const drag = this.attack.view.get();
		const angle = drag && handAim(drag);
		if (angle !== null) {
			return { target: null, marker: { kind: "attack", angle } };
		}
		return {
			target: this.attackTarget(hero, state),
			marker: this.frostMarker(state),
		};
	}

	private createAbility(key: AbilityKey) {
		const mustAim = () =>
			this.hero !== null && isAimed(abilitiesOf[this.hero.heroClass][key]);
		return new DragButton({
			canPress: () => this.hero !== null && this.canUse(key, this.hero),
			down: () => {
				if (!mustAim()) this.fired[key] = { byHand: null };
			},
			up: (drag) => {
				if (!mustAim() || drag.stage === "back") return;
				this.fired[key] = { byHand: handAim(drag) };
			},
		});
	}

	private canUse(key: AbilityKey, hero: HeroState) {
		return hero.cooldowns[key] === 0 && !isHelpless(hero);
	}

	private letGoOfAbilities() {
		for (const key of ABILITY_KEYS) {
			this.abilities[key].letGo();
			this.fired[key] = null;
		}
	}

	/** Whether the next input uses an ability, which then also has its aim. */
	private useAbility(
		key: AbilityKey,
		hero: HeroState,
		state: MatchState,
		isWalking: boolean,
	) {
		const press = this.fired[key];
		this.fired[key] = null;
		if (!press || !this.canUse(key, hero)) return false;
		const ability = abilitiesOf[hero.heroClass][key];
		const facing = this.facing ?? hero.aim;
		if (isAimed(ability)) {
			this.abilityAim.keep(
				press.byHand ??
					this.abilityTarget(ability, hero, state)?.angle ??
					facing,
			);
		} else if (ability === "roll" && !isWalking) {
			// Who walks rolls that way, whatever the aim is. Who has just used
			// another ability looks where that one went.
			this.abilityAim.keep(this.abilityAim.current ?? facing);
		} else if (ability === "frost") {
			this.frost = { at: { x: hero.x, y: hero.y }, step: state.step };
		}
		return true;
	}

	private attackTarget(hero: HeroState, state: MatchState) {
		return this.autoAim?.(hero, state, attackReach(hero.heroClass)) ?? null;
	}

	private abilityTarget(
		ability: AimedAbility,
		hero: HeroState,
		state: MatchState,
	) {
		return this.autoAim?.(hero, state, abilityReach[ability]) ?? null;
	}

	private frostMarker({ step }: MatchState): AimMarker | null {
		if (!this.frost) return null;
		const { at, step: since } = this.frost;
		// It is negative in the next match.
		const shown = step - since;
		return shown >= 0 && shown < FROST_SHOWS ? { kind: "frost", at } : null;
	}
}
