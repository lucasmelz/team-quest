import * as Phaser from "phaser";
import type { MatchState } from "../../sim/state";
import type { TiledMap } from "../../sim/tiledMap";
import {
	type MinimapBrush,
	drawMinimap,
	minimapSize,
	paintTerrain,
} from "../match/minimap";
import { PixelBox } from "./PixelBox";
import { COLORS, MARGIN } from "./hudStyle";

export type MinimapData = {
	map: TiledMap;
	/** Both are asked before every frame. */
	getPlayerId: () => number;
	getState: () => MatchState;
};

/** Around the map, in the lighter colour and then in the darker one. */
const FRAME = 3;
const TERRAIN = "minimap-terrain";

/** The whole map in the corner of the screen, over the match. */
export class Minimap extends Phaser.Scene {
	private shown!: MinimapData;
	private dots!: Phaser.GameObjects.Graphics;
	private readonly brush: MinimapBrush = {
		square: (color, x, y, side) =>
			this.dots
				.fillStyle(color)
				.fillRect(x - side / 2, y - side / 2, side, side),
		circle: (color, x, y, radius) =>
			this.dots.fillStyle(color).fillCircle(x, y, radius),
	};

	constructor() {
		super("Minimap");
	}

	init(data: MinimapData) {
		this.shown = data;
	}

	create() {
		const { map } = this.shown;
		this.drawTerrain(map);

		const { width, height } = minimapSize(map);
		const x = this.scale.width - width - MARGIN;
		const y = this.scale.height - height - MARGIN;
		new PixelBox(this, {
			x: x - FRAME,
			y: y - FRAME,
			width: width + FRAME * 2,
			height: height + FRAME * 2,
		}).setColors(COLORS.ink, COLORS.edge);
		this.add
			.image(x, y, TERRAIN)
			.setOrigin(0)
			.setDisplaySize(width, height);
		this.dots = this.add.graphics({ x, y });
	}

	override update() {
		const { map, getPlayerId, getState } = this.shown;
		this.dots.clear();
		drawMinimap(this.brush, getState(), getPlayerId(), map);
	}

	private drawTerrain(map: TiledMap) {
		if (this.textures.exists(TERRAIN)) this.textures.remove(TERRAIN);
		const texture = this.textures.createCanvas(TERRAIN, map.width, map.height);
		if (!texture) return;
		paintTerrain(texture.context, map);
		texture.refresh();
	}
}
