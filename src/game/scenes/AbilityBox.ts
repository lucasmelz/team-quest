import type * as Phaser from "phaser";
import { abilitiesOf, cooldownSteps } from "../../sim/abilities";
import { hasEffect } from "../../sim/effects";
import { STEPS_PER_SECOND } from "../../sim/simulation";
import type { AbilityKey, HeroState } from "../../sim/state";
import { abilityNames } from "../abilityNames";
import { abilityIcons } from "../icons";
import { PixelBox } from "./PixelBox";
import {
	type AddText,
	COLORS,
	placeInRow,
	setTextColor,
} from "./hudStyle";

export const ABILITY_BOX = { width: 64, height: 66 };
const ICON_SIZE = 48;
/** From the top of the box to the middle of the text. */
const LABEL_Y = 57;
const SECONDS_Y = 25;
/** Between the key and the name. */
const LABEL_GAP = 4;
/** Of an icon that the player can't use now. */
const FAINT = 0.4;

/** The same picture without its colours, made when it is first needed. */
const greyOf = (scene: Phaser.Scene, key: string) => {
	const greyKey = `${key}-grey`;
	if (scene.textures.exists(greyKey)) return greyKey;
	const image = scene.textures.get(key).getSourceImage() as HTMLImageElement;
	const texture = scene.textures.createCanvas(greyKey, image.width, image.height);
	if (!texture) return key;
	texture.context.drawImage(image, 0, 0);
	const pixels = texture.context.getImageData(0, 0, image.width, image.height);
	const { data } = pixels;
	for (let at = 0; at < data.length; at += 4) {
		// How bright the eye sees each colour.
		const grey = data[at]! * 0.3 + data[at + 1]! * 0.59 + data[at + 2]! * 0.11;
		data.fill(grey, at, at + 3);
	}
	texture.context.putImageData(pixels, 0, 0);
	texture.refresh();
	return greyKey;
};

/** One ability of the player's Hero: its icon, key, name and cooldown. */
export class AbilityBox {
	private readonly scene: Phaser.Scene;
	private readonly key: AbilityKey;
	private readonly middle: number;
	private readonly box: PixelBox;
	private readonly icon: Phaser.GameObjects.Image;
	private readonly shade: Phaser.GameObjects.Rectangle;
	private readonly keyText: Phaser.GameObjects.Text;
	private readonly nameText: Phaser.GameObjects.Text;
	private readonly secondsText: Phaser.GameObjects.Text;

	/** `x` and `y` are its top left corner. */
	constructor(
		scene: Phaser.Scene,
		key: AbilityKey,
		{ x, y }: { x: number; y: number },
		addText: AddText,
	) {
		const { width, height } = ABILITY_BOX;
		this.scene = scene;
		this.key = key;
		this.middle = x + width / 2;
		this.box = new PixelBox(scene, { x, y, width, height });
		// Any icon will do until the first frame.
		this.icon = scene.add
			.image(this.middle - ICON_SIZE / 2, y, abilityIcons.charge)
			.setOrigin(0);
		// It gets lower as the cooldown runs out.
		this.shade = scene.add
			.rectangle(x, y + height, width, height, 0x000000, 0.5)
			.setOrigin(0, 1);
		this.keyText = addText(x, y + LABEL_Y, 16)
			.setOrigin(0, 0.5)
			.setText(key.toUpperCase());
		this.nameText = addText(x, y + LABEL_Y, 16).setOrigin(0, 0.5);
		this.secondsText = addText(this.middle, y + SECONDS_Y, 36, 4).setColor(
			COLORS.white,
		);
	}

	draw(hero: HeroState) {
		const ability = abilitiesOf[hero.heroClass][this.key];
		const cooldown = hero.cooldowns[this.key];
		const isReady = cooldown === 0;
		const isHelpless = Boolean(hero.death) || hasEffect(hero, "stun");
		const canUse = isReady && !isHelpless;

		this.box.setColors(
			canUse ? COLORS.ready : COLORS.panel,
			canUse ? COLORS.gold : COLORS.ink,
		);
		const icon = abilityIcons[ability];
		this.icon
			.setTexture(isHelpless ? greyOf(this.scene, icon) : icon)
			.setAlpha(canUse ? 1 : FAINT);
		this.shade.setScale(1, cooldown / cooldownSteps(ability));
		this.secondsText
			.setVisible(!isReady)
			.setText(String(Math.ceil(cooldown / STEPS_PER_SECOND)));

		this.nameText.setText(abilityNames[ability]);
		setTextColor(this.keyText, canUse ? COLORS.gold : COLORS.quiet);
		setTextColor(this.nameText, canUse ? COLORS.text : COLORS.quiet);
		const width = this.keyText.width + LABEL_GAP + this.nameText.width;
		placeInRow(
			[this.keyText, this.nameText],
			this.middle - width / 2,
			LABEL_GAP,
		);
	}
}
