import type { Credit } from "./credits";

const font = (name: string, owner: string, year: number, url: string): Credit => ({
	path: `fonts/${name}`,
	folder: "fonts",
	notes: `Unchanged, from Fontsource. Copyright ${year} ${owner}.`,
	authors: [owner],
	licenses: ["OFL 1.1"],
	urls: [url],
});

const SOFT_TYPE = [
	"The Soft Type Project Authors",
	2023,
	"https://github.com/scfried/soft-type-jersey",
] as const;

/** They come from npm packages and not from public/, so no CSV lists them. */
export const fontCredits: readonly Credit[] = [
	font("Jersey 10", ...SOFT_TYPE),
	font("Jersey 20", ...SOFT_TYPE),
	font(
		"Atkinson Hyperlegible",
		"Braille Institute of America, Inc",
		2020,
		"https://fontsource.org/fonts/atkinson-hyperlegible",
	),
];
