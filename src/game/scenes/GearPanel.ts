import type * as Phaser from "phaser";
import {
	GEAR_SLOTS,
	type BuyProblem,
	buyProblem,
	nextPrice,
} from "../../sim/gear";
import type { GearSlot, HeroState } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";
import { gearIconOf } from "../icons";
import { GEAR_KEYS } from "../input/gearKeys";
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

const NAMES: Record<GearSlot, string> = {
	weapon: "Weapon",
	armour: "Armour",
	boots: "Boots",
};

/** How long the answer to a key that bought nothing stays, in ms. */
const PROBLEM_MS = 2500;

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
		const nameText = addLeft(TEXT.nameY).setText(NAMES[slot]);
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
		const price = nextPrice(hero, this.slot);
		const canBuy = buyProblem(hero, this.slot, base) === null;
		const isEnough = price !== null && hero.gold >= price;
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
		this.hintText.setText(isProblem ? this.problem.text : hintFor(hero, base));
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
					text: explain(problem, hero, slot),
					until: this.scene.time.now + PROBLEM_MS,
				}
			: { text: "", until: 0 };
	}
}

const explain = (problem: BuyProblem, hero: HeroState, slot: GearSlot) => {
	switch (problem) {
		case "dead":
			return "You can't buy while you are dead";
		case "complete":
			return `You have the best ${NAMES[slot].toLowerCase()}`;
		case "away":
			return "You can only buy in your base";
		case "gold":
			return `You need ${(nextPrice(hero, slot) ?? 0) - hero.gold} more gold`;
	}
};

/** What to do next, if there is something to buy. */
const hintFor = (hero: HeroState, base: Rect) => {
	const problems = GEAR_SLOTS.map((slot) => buyProblem(hero, slot, base));
	if (problems.includes(null)) return "Press 1, 2 or 3 to buy";
	const isEnough = GEAR_SLOTS.some(
		(slot) => hero.gold >= (nextPrice(hero, slot) ?? Infinity),
	);
	return isEnough && problems.includes("away") 
		? "You can afford gear. Buy in your base"
		: "";
};
