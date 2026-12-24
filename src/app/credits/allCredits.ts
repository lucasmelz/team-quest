import { groupCredits, parseCredits } from "./credits";

/**
 * Every `CREDITS.csv` next to the art and sounds, by path. They are part of this
 * module, which is only loaded with the credits page.
 */
const csvFiles = import.meta.glob<string>(
	"../../../public/assets/**/CREDITS.csv",
	{ query: "?raw", import: "default", eager: true },
);

/** The credits of every shipped file, in the order of the page. */
export const creditSections = groupCredits(
	Object.entries(csvFiles).flatMap(([path, csv]) =>
		parseCredits(
			path.replace(/^.*\/public\//, "").replace("/CREDITS.csv", ""),
			csv,
		),
	),
);
