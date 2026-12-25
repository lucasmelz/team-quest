import tables from "virtual:credits-tables";
import { groupCredits, parseCredits } from "./credits";

/**
 * The credits of every shipped file, in the order of the page. The tables are
 * part of this module, which is only loaded with the credits page.
 */
export const creditSections = groupCredits(
	Object.entries(tables).flatMap(([path, csv]) =>
		parseCredits(path.replace("/CREDITS.csv", ""), csv),
	),
);
