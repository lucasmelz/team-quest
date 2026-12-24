import type * as Phaser from "phaser";
import {
	GEAR_SLOTS,
	type BuyProblem,
	buyProblem,
	nextPrice,
} from "../../sim/gear";
import type { GearSlot, HeroState } from "../../sim/state";
import type { Rect } from "../../sim/tileGrid";
import { GEAR_KEYS } from "../input/gearKeys";

const BOX = { width: 112, height: 46, gap: 9 };
/** One small square for each tier that can be bought. */
const PIP = { count: 3, size: 8, gap: 4 };

const COLORS = {
	gold: "#fcd34d",
	problem: "#fca5a5",
	pip: 0xfcd34d,
	noPip: 0x4b5563,
	canBuy: 0xfcd34d,
	canNotBuy: 0x6b7280,
};

const NAMES: Record<GearSlot, string> = {
	weapon: "Weapon",
	armour: "Armour",
	boots: "Boots",
};

/** How long the answer to a key that bought nothing stays, in ms. */
const PROBLEM_MS = 2500;

type AddText = (x: number, y: number, size: number) => Phaser.GameObjects.Text;

/** One slot: its key, its tier and what the next one costs. */
class GearBox {
	private readonly slot: GearSlot;
	private readonly frame: Phaser.GameObjects.Rectangle;
	private readonly nameText: Phaser.GameObjects.Text;
	private readonly priceText: Phaser.GameObjects.Text;
	private readonly pips: Phaser.GameObjects.Rectangle[];

	/** `x` and `y` are its middle. */
	constructor(
		scene: Phaser.Scene,
		slot: GearSlot,
		{ x, y }: { x: number; y: number },
		addText: AddText,
	) {
		this.slot = slot;
		this.frame = scene.add.rectangle(x, y, BOX.width, BOX.height, 0x1f2937, 0.85);
		const left = x - BOX.width / 2 + 8;
		this.nameText = addText(left, y - 10, 15)
			.setOrigin(0, 0.5)
			.setText(`${GEAR_KEYS[slot].label}  ${NAMES[slot]}`);
		this.priceText = addText(left, y + 11, 16).setOrigin(0, 0.5);
		this.pips = Array.from({ length: PIP.count }, (_, index) => {
			const right = x + BOX.width / 2 - 8 - PIP.size / 2;
			const fromRight = (PIP.count - 1 - index) * (PIP.size + PIP.gap);
			return scene.add.rectangle(right - fromRight, y + 11, PIP.size, PIP.size);
		});
	}

	draw(hero: HeroState, base: Rect) {
		const price = nextPrice(hero, this.slot);
		const canBuy = buyProblem(hero, this.slot, base) === null;
		const isEnough = price !== null && hero.gold >= price;
		this.pips.forEach((pip, index) =>
			pip.setFillStyle(
				index < hero.gear[this.slot] ? COLORS.pip : COLORS.noPip,
			),
		);
		this.priceText
			.setText(price === null ? "Best" : String(price))
			.setColor(isEnough ? COLORS.gold : "#ffffff")
			.setAlpha(isEnough ? 1 : 0.6);
		this.nameText.setAlpha(canBuy ? 1 : 0.7);
		this.frame.setStrokeStyle(2, canBuy ? COLORS.canBuy : COLORS.canNotBuy);
	}
}

/** The player's gold and gear, what comes next, and whether they can buy it. */
export class GearPanel {
	private readonly scene: Phaser.Scene;
	private readonly boxes: readonly GearBox[];
	private readonly goldText: Phaser.GameObjects.Text;
	private readonly hintText: Phaser.GameObjects.Text;
	/** What went wrong with the last key, and until when to say so. */
	private problem = { text: "", until: 0 };

	/** `x` is its middle, and `bottom` its lower edge. */
	constructor(
		scene: Phaser.Scene,
		{ x, bottom }: { x: number; bottom: number },
		addText: AddText,
	) {
		this.scene = scene;
		const step = BOX.width + BOX.gap;
		this.boxes = GEAR_SLOTS.map(
			(slot, index) =>
				new GearBox(
					scene,
					slot,
					{ x: x + (index - 1) * step, y: bottom - BOX.height / 2 },
					addText,
				),
		);
		const left = x - step - BOX.width / 2;
		const above = bottom - BOX.height - 14;
		this.goldText = addText(left, above, 20)
			.setOrigin(0, 0.5)
			.setColor(COLORS.gold);
		this.hintText = addText(x + step + BOX.width / 2, above, 14).setOrigin(1, 0.5);
	}

	draw(hero: HeroState, base: Rect) {
		for (const box of this.boxes) box.draw(hero, base);
		this.goldText.setText(`${hero.gold} gold`);
		const isProblem = this.scene.time.now < this.problem.until;
		this.hintText
			.setText(isProblem ? this.problem.text : hintFor(hero, base))
			.setColor(isProblem ? COLORS.problem : "#ffffff");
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
	return isEnough && problems.includes("away") ? "Buy in your base" : "";
};
