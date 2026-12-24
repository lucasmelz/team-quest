/** The map, under `assets/`. It names its own tile images. */
export const MAP_FILE = "lane-map.json";

/** The image behind the loading bar, under `assets/`. */
export const BACKGROUND_FILE = "bg.png";

/** Single images that a match draws, by texture key, under `assets/`. */
export const IMAGE_FILES = {
	"arrow-projectile": "lpc/arrow/arrow-facing-right.png",
	"bolt-projectile": "magic-bolt.png",
} as const;
