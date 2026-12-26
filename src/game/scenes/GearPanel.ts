import type * as Phaser from "phaser";
import { GEAR_SLOTS, buyProblem } from "../../sim/gear";
import type { GearSlot, HeroState } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";
import { gearIconOf } from "../icons";
import { GEAR_KEYS } from "../input/gearKeys";
import {
	PROBLEM_MS,
	explainProblem,
	gearNames,
	gearOffer,
	whereToBuy,
} from "../match/gearTexts";
import { PixelBox } from "./PixelBox";
import {
	type AddText,
	COLORS,
	GAP,
	placeInRow,
	setTextColor,
	toNumber,
} from "./hudStyle";

const BOX = { width: 112, height: 48 };
/** All places in a box are from its top left corner. */
const ICON = { x: 6, y: 6, size: 36, inset: 2 };
const TEXT = { x: 48, size: 16, nameY: 15, priceY: 33, gap: 4 };
/** One small square for each tier that can be bought. */
const TIER = { count: 3, size: 7, gap: 2, fromRight: 6 };
/** From the boxes up to the middle of the gold. */
const GOLD_ABOVE = 20;

/** What to do next, if there is something to buy. */
const HINTS = {
	here: "Press 1, 2 or 3 to buy",
	base: "You can afford gear. Buy in your base",
};

/** One slot: what the Hero wears, its key, its tier and what the next one costs. */
class GearBox {
	private readonly slot: GearSlot;
	private readonly box: PixelBox;
	private readonly icon: Phaser.GameObjects.Image;
	private readonly keyText: Phaser.GameObjects.Text;
	private readonly priceText: Phaser.GameObjects.Text;
	private readonly tiers: readonly Phaser.GameObjects.Rectangle[];

	/** `x` and `y` are its top left corner. */
	constructor(
		scene: Phaser.Scene,
		slot: GearSlot,
		{ x, y }: { x: number; y: number },
		addText: AddText,
	) {
		this.slot = slot;
		this.box = new PixelBox(scene, { x, y, ...BOX });
		scene.add
			.rectangle(
				x + ICON.x,
				y + ICON.y,
				ICON.size,
				ICON.size,
				toNumber(COLORS.raised),
			)
			.setOrigin(0);
		// Any item will do until the first frame.
		this.icon = scene.add
			.image(
				x + ICON.x + ICON.inset,
				y + ICON.y + ICON.inset,
				gearIconOf("knight", slot, { weapon: 0, armour: 0, boots: 0 }),
			)
			.setOrigin(0);

		const addLeft = (fromTop: number) =>
			addText(x + TEXT.x, y + fromTop, TEXT.size).setOrigin(0, 0.5);
		this.keyText = addLeft(TEXT.nameY).setText(GEAR_KEYS[slot].label);
		const nameText = addLeft(TEXT.nameY).setText(gearNames[slot]);
		placeInRow([this.keyText, nameText], x + TEXT.x, TEXT.gap);
		this.priceText = addLeft(TEXT.priceY);

		const right = x + BOX.width - TIER.fromRight;
		this.tiers = Array.from({ length: TIER.count }, (_, index) =>
			scene.add
				.rectangle(
					right - (TIER.count - 1 - index) * (TIER.size + TIER.gap),
					y + TEXT.priceY,
					TIER.size,
					TIER.size,
				)
				.setOrigin(1, 0.5),
		);
	}

	draw(hero: HeroState, base: Rect) {
		const { price, missing, canBuy } = gearOffer(hero, this.slot, base);
		const isEnough = price !== null && missing === 0;
		this.box.setColors(COLORS.panel, canBuy ? COLORS.gold : COLORS.ink);
		this.icon.setTexture(gearIconOf(hero.heroClass, this.slot, hero.gear));
		this.tiers.forEach((tier, index) =>
			tier.setFillStyle(
				toNumber(index < hero.gear[this.slot] ? COLORS.gold : COLORS.noTier),
			),
		);
		this.priceText.setText(price === null ? "Best" : String(price));
		setTextColor(this.keyText, COLORS.gold);
		setTextColor(this.priceText, isEnough ? COLORS.gold : COLORS.quiet);
	}
}

/** The player's gold and gear, what comes next, and whether they can buy it. */
export class GearPanel {
	private readonly scene: Phaser.Scene;
	private readonly boxes: readonly GearBox[];
	private readonly goldText: Phaser.GameObjects.Text;
	private readonly hintText: Phaser.GameObjects.Text;
	private readonly right: number;
	/** What went wrong with the last key, and until when to say so. */
	private problem = { text: "", until: 0 };

	/** `x` is its middle, and `bottom` its lower edge. */
	constructor(
		scene: Phaser.Scene,
		{ x, bottom }: { x: number; bottom: number },
		addText: AddText,
	) {
		this.scene = scene;
		const step = BOX.width + GAP;
		const width = GEAR_SLOTS.length * step - GAP;
		const left = x - width / 2;
		const top = bottom - BOX.height;
		this.right = left + width;
		this.boxes = GEAR_SLOTS.map(
			(slot, index) =>
				new GearBox(scene, slot, { x: left + index * step, y: top }, addText),
		);
		const above = top - GOLD_ABOVE;
		this.goldText = addText(left, above, 27, 4)
			.setOrigin(0, 0.5)
			.setColor(COLORS.gold);
		this.hintText = addText(left, above + 2, 18, 3).setOrigin(0, 0.5);
	}

	draw(hero: HeroState, base: Rect) {
		for (const box of this.boxes) box.draw(hero, base);
		this.goldText.setText(`${hero.gold} gold`);
		const isProblem = this.scene.time.now < this.problem.until;
		const where = whereToBuy(hero, base);
		const hint = where ? HINTS[where] : "";
		this.hintText.setText(isProblem ? this.problem.text : hint);
		setTextColor(this.hintText, isProblem ? COLORS.problem : COLORS.text);
		// It ends with the boxes, unless there is a lot of gold.
		const { x, width } = this.goldText;
		this.hintText.setX(
			Math.round(Math.max(this.right - this.hintText.width, x + width + GAP)),
		);
	}

	/** Says why a key buys nothing, if that is so. */
	answer(hero: HeroState, slot: GearSlot, base: Rect) {
		const problem = buyProblem(hero, slot, base);
		this.problem = problem
			? {
					text: explainProblem(problem, hero, slot),
					until: this.scene.time.now + PROBLEM_MS,
				}
			: { text: "", until: 0 };
	}
}
