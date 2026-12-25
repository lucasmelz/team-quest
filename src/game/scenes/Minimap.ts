import * as Phaser from "phaser";
import type { HeroState, MatchState } from "../../sim/state";
import { COLLISION_LAYER, type TiledMap } from "../../sim/tiledMap";
import { teamColors } from "../match/teamColors";
import { PixelBox } from "./PixelBox";
import { COLORS, MARGIN } from "./hudStyle";

export type MinimapData = {
	map: TiledMap;
	/** Both are asked before every frame. */
	getPlayerId: () => number;
	getState: () => MatchState;
};

/** Screen pixels for each tile of the map. */
const SCALE = 2;
/** Around the map, in the lighter colour and then in the darker one. */
const FRAME = 3;
/** A Core is the larger square. */
const BUILDING_SIZE = { tower: 7, core: 11 };
const TERRAIN = "minimap-terrain";

/** The colour of a tile is that of the last of these layers with a tile there. */
const LAYER_COLOURS = [
	["Grass", "#3b8f41"],
	["Paths", "#c1934f"],
	["Stone", "#c9cdb4"],
	[COLLISION_LAYER, "#123f26"],
] as const;

/** The whole map in the corner of the screen, over the match. */
export class Minimap extends Phaser.Scene {
	private shown!: MinimapData;
	private dots!: Phaser.GameObjects.Graphics;

	constructor() {
		super("Minimap");
	}

	init(data: MinimapData) {
		this.shown = data;
	}

	create() {
		const { map } = this.shown;
		this.drawTerrain(map);

		const [width, height] = [map.width * SCALE, map.height * SCALE];
		const x = this.scale.width - width - MARGIN;
		const y = this.scale.height - height - MARGIN;
		new PixelBox(this, {
			x: x - FRAME,
			y: y - FRAME,
			width: width + FRAME * 2,
			height: height + FRAME * 2,
		}).setColors(COLORS.ink, COLORS.edge);
		this.add.image(x, y, TERRAIN).setOrigin(0).setScale(SCALE);
		this.dots = this.add.graphics({ x, y });
	}

	override update() {
		const { map, getPlayerId, getState } = this.shown;
		const playerId = getPlayerId();
		const { heroes, minions, buildings } = getState();
		const scale = SCALE / map.tilewidth;
		this.dots.clear();
		for (const { team, kind, ground, health } of buildings) {
			if (health <= 0) continue;
			const size = BUILDING_SIZE[kind];
			const x = (ground.x + ground.width / 2) * scale - size / 2;
			const y = (ground.y + ground.height / 2) * scale - size / 2;
			this.dots.fillStyle(0x000000).fillRect(x - 1, y - 1, size + 2, size + 2);
			this.dots.fillStyle(teamColors[team]).fillRect(x, y, size, size);
		}
		for (const { team, x, y } of minions) {
			this.dots.fillStyle(teamColors[team]);
			this.dots.fillCircle(x * scale, y * scale, 2);
		}
		// The player's own Hero is on top and stands out by its white edge.
		const isPlayer = (hero: HeroState) => Number(hero.id === playerId);
		const inOrder = heroes
			.filter(({ death }) => !death)
			.sort((a, b) => isPlayer(a) - isPlayer(b));
		for (const { id, team, x, y } of inOrder) {
			this.dots.fillStyle(id === playerId ? 0xffffff : 0x000000);
			this.dots.fillCircle(x * scale, y * scale, 5);
			this.dots.fillStyle(teamColors[team]);
			this.dots.fillCircle(x * scale, y * scale, 3.5);
		}
	}

	/** One pixel for each tile. */
	private drawTerrain(map: TiledMap) {
		if (this.textures.exists(TERRAIN)) this.textures.remove(TERRAIN);
		const texture = this.textures.createCanvas(TERRAIN, map.width, map.height);
		if (!texture) return;
		for (const [name, colour] of LAYER_COLOURS) {
			texture.context.fillStyle = colour;
			map.layers
				.find((layer) => layer.name === name)
				?.data?.forEach((tile, index) => {
					if (tile === 0) return;
					const [x, y] = [index % map.width, Math.floor(index / map.width)];
					texture.context.fillRect(x, y, 1, 1);
				});
		}
		texture.refresh();
	}
}
