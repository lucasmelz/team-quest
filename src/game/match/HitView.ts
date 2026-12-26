import type * as Phaser from "phaser";
import { type Hit, hitLook, nextHit } from "./hitLook";

const WHITE = 0xffffff;

/** Where the copies are that stick out as a border, in map pixels. */
const BORDER = [
	{ x: -2, y: 0 },
	{ x: 2, y: 0 },
	{ x: 0, y: -2 },
	{ x: 0, y: 2 },
];

/** Shows that a Hero or minion was hit: all white at first, then with a border. */
export class HitView {
	/** Belongs right behind the character, in the same place as its images. */
	readonly border: Phaser.GameObjects.Container;
	private readonly scene: Phaser.Scene;
	/** White ones, of every image of the character. */
	private readonly copies: Phaser.GameObjects.Image[] = [];
	private last: Hit | null = null;

	constructor(scene: Phaser.Scene) {
		this.scene = scene;
		this.border = scene.add.container(0, 0).setVisible(false);
	}

	/** Begins to show a hit. */
	hit() {
		this.last = nextHit(this.last, this.scene.time.now);
	}

	/** `images` make up the character, and have to be ready to be shown. */
	draw(images: readonly Phaser.GameObjects.Image[]) {
		const { isWhite, border } = hitLook(this.last, this.scene.time.now);
		if (isWhite) for (const image of images) image.setTintFill(WHITE);

		this.border.setVisible(border > 0).setAlpha(border);
		if (border === 0) return;
		const places = images
			.filter(({ visible }) => visible)
			.flatMap((image) => BORDER.map((offset) => ({ image, offset })));
		while (this.copies.length < places.length) {
			const copy = this.scene.make.image({}, false).setTintFill(WHITE);
			this.copies.push(copy);
			this.border.add(copy);
		}
		this.copies.forEach((copy, index) => {
			const place = places[index];
			copy.setVisible(place !== undefined);
			if (!place) return;
			const { image, offset } = place;
			copy
				.setTexture(image.texture.key, image.frame.name)
				.setOrigin(image.originX, image.originY)
				.setPosition(image.x + offset.x, image.y + offset.y)
				.setRotation(image.rotation);
		});
	}

	destroy() {
		this.border.destroy();
	}
}
