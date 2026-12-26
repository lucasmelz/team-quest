import type { CSSProperties } from "react";

/**
 * The art behind the screens, under `assets/`. It repeats from side to side. The
 * last one is beside the match on phones.
 */
export const SCENERY_FILES = {
	start: "ui/start.png",
	lobby: "ui/lobby.png",
	road: "ui/road.png",
	side: "ui/side.png",
} as const;

/**
 * Puts the art behind an element with the class `scenery`. It is here and not in
 * the CSS, which would look for the file next to itself.
 */
export const sceneryStyle = (
	name: keyof typeof SCENERY_FILES,
): CSSProperties => ({
	backgroundImage: `url("assets/${SCENERY_FILES[name]}")`,
});
