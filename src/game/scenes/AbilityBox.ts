import type * as Phaser from "phaser";
import { abilitiesOf, cooldownSteps } from "../../sim/abilities";
import { hasEffect } from "../../sim/effects";
import { STEPS_PER_SECOND } from "../../sim/simulation";
import type { Ability, AbilityKey, HeroState } from "../../sim/state";

export const ABILITY_BOX = { width: 76, height: 46 };

const NAMES: Record<Ability, string> = {
	charge: "Charge",
	guard: "Guard",
	volley: "Volley",
	roll: "Roll",
	fireball: "Fireball",
	frost: "Frost",
};

/** One ability of the player's Hero: its key, its name and its cooldown. */
export class AbilityBox {
	private readonly key: AbilityKey;
	private readonly frame: Phaser.GameObjects.Rectangle;
	private readonly shade: Phaser.GameObjects.Rectangle;
	private readonly nameText: Phaser.GameObjects.Text;
	private readonly secondsText: Phaser.GameObjects.Text;
	private readonly keyText: Phaser.GameObjects.Text;

	/** `x` and `y` are its middle. */
	constructor(
		scene: Phaser.Scene,
		key: AbilityKey,
		{ x, y }: { x: number; y: number },
		addText: (x: number, y: number, size: number) => Phaser.GameObjects.Text,
	) {
		const { width, height } = ABILITY_BOX;
		this.key = key;
		this.frame = scene.add.rectangle(x, y, width, height, 0x1f2937, 0.85);
		// It gets lower as the cooldown runs out.
		this.shade = scene.add
			.rectangle(x, y + height / 2, width, height, 0x000000, 0.65)
			.setOrigin(0.5, 1);
		this.keyText = addText(x, y - 9, 20).setText(key.toUpperCase());
		this.nameText = addText(x, y + 13, 14);
		this.secondsText = addText(x, y - 9, 20);
	}

	draw(hero: HeroState) {
		const ability = abilitiesOf[hero.heroClass][this.key];
		const cooldown = hero.cooldowns[this.key];
		const isReady = cooldown === 0;
		const canUse = isReady && !hero.death && !hasEffect(hero, "stun");

		this.nameText.setText(NAMES[ability]).setAlpha(canUse ? 1 : 0.6);
		this.keyText.setAlpha(canUse ? 1 : 0.6);
		// The key moves aside for the seconds.
		const { x } = this.frame;
		this.keyText.setX(isReady ? x : x - 22);
		this.secondsText
			.setVisible(!isReady)
			.setX(x + 10)
			.setText(String(Math.ceil(cooldown / STEPS_PER_SECOND)));
		this.shade.setScale(1, cooldown / cooldownSteps(ability));
		this.frame.setStrokeStyle(2, canUse ? 0xfcd34d : 0x6b7280);
	}
}
