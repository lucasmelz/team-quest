import tables from "virtual:credits-tables";
import { groupCredits, parseCredits } from "./credits";
import { fontCredits } from "./fonts";

/**
 * The credits of every shipped file and font, in the order of the page. The tables
 * are part of this module, which is only loaded with the credits page.
 */
export const creditSections = groupCredits([
	...Object.entries(tables).flatMap(([path, csv]) =>
		parseCredits(path.replace("/CREDITS.csv", ""), csv),
	),
	...fontCredits,
]);
