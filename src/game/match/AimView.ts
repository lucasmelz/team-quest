import * as Phaser from "phaser";
import { balance } from "../../sim/balance";
import { type Fighter, isBuilding } from "../../sim/combat";
import type { MatchMap } from "../../sim/simulation";
import type { HeroState } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import type { AimMarker, Aiming } from "../input/TouchInput";
import { type Reach, createReach } from "./reach";

const COLORS = {
	light: 0xffe09a,
	gold: 0xffcf66,
	ink: 0x120b06,
	cross: 0xfff6dc,
};

/** The markers on the ground, in pixels of the map. */
const LINE = {
	/** From the middle of the Hero to where a line begins, and half its width. */
	from: 26,
	side: 7,
	/** How wide the edge is, and the ink around the edges of an ability's. */
	edge: 3,
	light: 4,
	ink: 10,
};
const ARROW = { from: 20, side: 19, head: 33, headLength: 30 };
/** Each part of a line, and the gap after it. */
const DASHES = { arrow: [11, 11], line: [12, 8], circle: [16, 9] } as const;
type Dashes = (typeof DASHES)[keyof typeof DASHES];
const FIREBALL = { from: 24, side: 12, crossArm: 11, crossWidth: 5.5 };
/** Of the inside of each marker. */
const FILL = {
	attack: 0.38,
	charge: 0.38,
	volley: 0.28,
	line: 0.3,
	fireball: 0.38,
	frost: 0.25,
};
/** From a position down to the ground, where a Hero stands. */
const FEET = 27;
/** While auto-aim chooses the angle. */
const NOT_BY_HAND = 0.75;

/** The four corners around whoever auto-aim has chosen. */
const BRACKETS = { arm: 14, width: 4, edge: 3 };
/** How far they are from a Hero's position, and from a minion's. */
const AROUND = {
	hero: { left: -34, right: 34, top: -34, bottom: 36 },
	minion: { left: -26, right: 26, top: -18, bottom: 36 },
};
/** Around the ground of a building, and up its walls. */
const BUILDING = { side: 6, up: 72 };

type Layers = {
	groundLayer: Phaser.GameObjects.Layer;
	healthBarLayer: Phaser.GameObjects.Layer;
};

const boxAround = (fighter: Fighter) => {
	if (isBuilding(fighter)) {
		const { x, y, width, height } = fighter.ground;
		const { side, up } = BUILDING;
		return {
			left: x - side,
			right: x + width + side,
			top: y + height - up,
			bottom: y + height + side,
		};
	}
	const { x, y } = fighter;
	const around = "heroClass" in fighter ? AROUND.hero : AROUND.minion;
	return {
		left: x + around.left,
		right: x + around.right,
		top: y + around.top,
		bottom: y + around.bottom,
	};
};

/** How the player of a phone aims: a marker on the ground, or brackets. */
export class AimView {
	private readonly reach: Reach;
	private readonly marker: Phaser.GameObjects.Graphics;
	/** Above everyone, because a Tower is higher than its brackets. */
	private readonly brackets: Phaser.GameObjects.Graphics;

	constructor(
		scene: Phaser.Scene,
		{ groundLayer, healthBarLayer }: Layers,
		map: Pick<MatchMap, "grid" | "buildings">,
	) {
		this.reach = createReach(map);
		this.marker = new Phaser.GameObjects.Graphics(scene);
		groundLayer.add(this.marker);
		this.brackets = new Phaser.GameObjects.Graphics(scene);
		healthBarLayer.add(this.brackets);
	}

	draw(hero: HeroState, { target, marker }: Aiming) {
		this.marker.clear().setPosition(hero.x, hero.y).setRotation(0).setAlpha(1);
		if (marker) this.drawMarker(hero, marker);
		this.brackets.clear();
		if (target) this.drawBrackets(target.fighter);
	}

	/** Only a Volley's is not turned, so all others point to the right. */
	private drawMarker(hero: HeroState, marker: AimMarker) {
		if ("byHand" in marker && !marker.byHand) this.marker.setAlpha(NOT_BY_HAND);
		switch (marker.kind) {
			case "attack": {
				const { range } = balance[hero.heroClass];
				const { from, side, edge } = LINE;
				const length = this.reach.shot(hero, marker.angle, range) - from;
				if (length <= 0) return;
				this.marker
					.setRotation(marker.angle)
					.fillStyle(COLORS.light, FILL.attack)
					.fillRect(from, -side, length, side * 2)
					.lineStyle(edge, COLORS.light)
					.strokeRect(from, -side, length, side * 2);
				return;
			}
			case "charge":
				this.marker.setRotation(marker.angle);
				this.drawArrow(this.reach.charge(hero, marker.angle));
				return;
			case "volley":
				this.drawFan(hero, marker.angle);
				return;
			case "fireball":
				this.marker.setRotation(marker.angle);
				this.drawFireball(this.reach.fireball(hero, marker.angle));
				return;
			case "frost": {
				// At the feet, like the ice that comes with it.
				const { x, y } = marker.at;
				this.marker.setPosition(x, y + FEET);
				this.drawArea(0, balance.mage.frost.radius, FILL.frost);
			}
		}
	}

	/** Ends at the front of a Hero who has gone so far. */
	private drawArrow(distance: number) {
		const { from, side, head, headLength } = ARROW;
		const end = distance + balance.hero.body.right;
		const neck = end - headLength;
		// Right at a wall, only the head is left.
		const start = Math.min(from, neck);
		const corners = [
			[start, -side],
			[neck, -side],
			[neck, -head],
			[end, 0],
			[neck, head],
			[neck, side],
			[start, side],
		] as const;
		this.drawShape(
			corners.map(([x, y]) => ({ x, y })),
			FILL.charge,
		);
	}

	private drawFan(hero: HeroState, aim: number) {
		const endOf = ({ angle, distance }: { angle: number; distance: number }) => ({
			x: Math.cos(angle) * distance,
			y: Math.sin(angle) * distance,
		});
		const middle = { x: 0, y: 0 };
		const edge = this.reach.fan(hero, aim).map(endOf);
		this.drawShape([middle, ...edge], FILL.volley);
		this.marker.lineStyle(LINE.edge, COLORS.light);
		// The first and the last are the sides.
		for (const arrow of this.reach.arrows(hero, aim).slice(1, -1)) {
			this.dashLine(middle, endOf(arrow), DASHES.arrow);
		}
	}

	private drawFireball(distance: number) {
		const { from, side, crossArm, crossWidth } = FIREBALL;
		const { radius } = balance.mage.fireball;
		const end = distance - radius;
		if (end > from) {
			this.marker
				.fillStyle(COLORS.light, FILL.line)
				.fillRect(from, -side, end - from, side * 2)
				.lineStyle(LINE.light, COLORS.light);
			for (const y of [-side, side]) {
				this.dashLine({ x: from, y }, { x: end, y }, DASHES.line);
			}
			this.dashLine({ x: from, y: -side }, { x: from, y: side }, DASHES.line);
		}
		this.drawArea(distance, radius, FILL.fireball);
		this.marker
			.fillStyle(COLORS.cross)
			.fillRect(
				distance - crossArm,
				-crossWidth / 2,
				crossArm * 2,
				crossWidth,
			)
			.fillRect(
				distance - crossWidth / 2,
				-crossArm,
				crossWidth,
				crossArm * 2,
			);
	}

	/** A circle, so far to the right. */
	private drawArea(x: number, radius: number, fill: number) {
		this.marker
			.fillStyle(COLORS.light, fill)
			.fillCircle(x, 0, radius)
			.lineStyle(LINE.ink, COLORS.ink)
			.strokeCircle(x, 0, radius)
			.lineStyle(LINE.light, COLORS.light);
		const [dash, gap] = DASHES.circle;
		// As many as fit, so that the last gap is like the others.
		const count = Math.round((Math.PI * 2 * radius) / (dash + gap));
		const turn = (Math.PI * 2) / count;
		for (let i = 0; i < count; i++) {
			const start = i * turn;
			this.marker
				.beginPath()
				.arc(x, 0, radius, start, start + (turn * dash) / (dash + gap))
				.strokePath();
		}
	}

	private drawShape(corners: Point[], fill: number) {
		this.marker
			.fillStyle(COLORS.light, fill)
			.fillPoints(corners, true)
			.lineStyle(LINE.ink, COLORS.ink)
			.strokePoints(corners, true, true)
			.lineStyle(LINE.light, COLORS.light)
			.strokePoints(corners, true, true);
	}

	private dashLine(from: Point, to: Point, [dash, gap]: Dashes) {
		const [x, y] = [to.x - from.x, to.y - from.y];
		const length = Math.hypot(x, y);
		for (let at = 0; at < length; at += dash + gap) {
			const [start, end] = [at / length, Math.min(1, (at + dash) / length)];
			this.marker.lineBetween(
				from.x + x * start,
				from.y + y * start,
				from.x + x * end,
				from.y + y * end,
			);
		}
	}

	private drawBrackets(fighter: Fighter) {
		const { left, right, top, bottom } = boxAround(fighter);
		const { arm, width, edge } = BRACKETS;
		/** All of them, larger by `more` on every side. */
		const drawAll = (more: number) => {
			for (const [x, across] of [
				[left, 1],
				[right, -1],
			] as const) {
				for (const [y, down] of [
					[top, 1],
					[bottom, -1],
				] as const) {
					const box = (long: number, high: number) => {
						const [endX, endY] = [x + across * long, y + down * high];
						this.brackets.fillRect(
							Math.round(Math.min(x, endX)) - more,
							Math.round(Math.min(y, endY)) - more,
							long + more * 2,
							high + more * 2,
						);
					};
					box(arm, width);
					box(width, arm);
				}
			}
		};
		this.brackets.fillStyle(COLORS.ink);
		drawAll(edge);
		this.brackets.fillStyle(COLORS.gold);
		drawAll(0);
	}
}
