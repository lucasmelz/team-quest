import * as Phaser from "phaser";

/** How much of the colours goes, and how much of the light stays. */
const GREY = { grey: 0.85, light: 0.55 };

/** How bright the eye sees red, green and blue, as CSS has it. */
const [RED, GREEN, BLUE] = [0.2126, 0.7152, 0.0722];

/** What becomes of each colour, as a matrix for red, green, blue and alpha. */
const matrixOf = ({ grey, light }: typeof GREY) => {
	const row = (own: number) => [
		...[RED, GREEN, BLUE].map(
			(part, index) => light * (part * grey + (index === own ? 1 - grey : 0)),
		),
		0,
		0,
	];
	return [...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0];
};

/**
 * Turns the whole picture grey and dark while the player of a phone is dead. The
 * graphics card does it in one more pass over the picture's own 960×540 px. A CSS
 * filter would do it for every pixel of the screen, which has several times more.
 */
export class GreyPicture {
	private readonly passes: readonly Phaser.Renderer.WebGL.Pipelines.PostFXPipeline[];

	/** It gets everything ready now, so that nothing stops when the Hero dies. */
	constructor(scene: Phaser.Scene) {
		if (scene.renderer.type !== Phaser.WEBGL) {
			this.passes = [];
			return;
		}
		const camera = scene.cameras.main;
		const effect = camera.postFX.addColorMatrix();
		effect.multiply(matrixOf(GREY));
		this.passes = [camera.getPostPipeline(String(effect.type))].flat();
		this.show(false);
	}

	/** It costs nothing while it isn't shown. */
	show(isGrey: boolean) {
		for (const pass of this.passes) pass.active = isGrey;
	}
}
