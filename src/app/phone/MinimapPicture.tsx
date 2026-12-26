import { useCallback } from "react";
import type { Watched } from "../../game/Watched";
import {
	type MinimapBrush,
	drawMinimap,
	minimapSize,
	paintTerrain,
} from "../../game/match/minimap";
import type { MatchFrame } from "../../game/phoneLink";
import type { TiledMap } from "../../sim/tiledMap";
import { useWatched } from "./useWatched";

/** In CSS px. It is smaller than on a computer, and all of it in the same way. */
const WIDTH = 140;

const cssColor = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

const brushFor = (context: CanvasRenderingContext2D): MinimapBrush => ({
	square: (color, x, y, side) => {
		context.fillStyle = cssColor(color);
		context.fillRect(x - side / 2, y - side / 2, side, side);
	},
	circle: (color, x, y, radius) => {
		context.fillStyle = cssColor(color);
		context.beginPath();
		context.arc(x, y, radius, 0, Math.PI * 2);
		context.fill();
	},
});

/** The ground with one pixel for each tile, because it never changes. */
const terrainOf = (map: TiledMap) => {
	const terrain = document.createElement("canvas");
	terrain.width = map.width;
	terrain.height = map.height;
	const context = terrain.getContext("2d");
	if (context) paintTerrain(context, map);
	return terrain;
};

/** The whole map with everyone on it. It is drawn for every frame, without React. */
export const MinimapPicture = ({ frame }: { frame: Watched<MatchFrame> }) => {
	const tiled = useWatched(frame, (shown) => shown.tiled);
	const height = Math.round((WIDTH * tiled.height) / tiled.width);
	const keepDrawing = useCallback(
		(canvas: HTMLCanvasElement | null) => {
			const context = canvas?.getContext("2d");
			if (!canvas || !context) return;
			const full = minimapSize(tiled);
			const terrain = terrainOf(tiled);
			const brush = brushFor(context);
			const draw = () => {
				// As many pixels as the screen has there, or it would be blurred.
				const density = window.devicePixelRatio;
				const [across, down] = [WIDTH, height].map((length) =>
					Math.round(length * density),
				) as [number, number];
				// Setting it empties the canvas, so only when the screen is another one.
				if (canvas.width !== across) canvas.width = across;
				if (canvas.height !== down) canvas.height = down;
				context.setTransform(across / full.width, 0, 0, down / full.height, 0, 0);
				context.imageSmoothingEnabled = false;
				context.drawImage(terrain, 0, 0, full.width, full.height);
				const { state, hero } = frame.get();
				drawMinimap(brush, state, hero.id, tiled);
			};
			draw();
			return frame.watch(draw);
		},
		[frame, tiled, height],
	);
	return (
		<canvas
			ref={keepDrawing}
			className="hud-minimap framed"
			style={{ width: WIDTH, height }}
			role="img"
			aria-label="Minimap"
		/>
	);
};
