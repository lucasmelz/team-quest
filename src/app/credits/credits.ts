/** Who made one shipped file, from a row of a `CREDITS.csv`. */
export type Credit = {
	/** Its path in the site, such as "assets/sounds/hit.wav". */
	path: string;
	/** The folder of the `CREDITS.csv`, such as "assets/sounds". */
	folder: string;
	/** Where it comes from, and what was changed. */
	notes: string;
	authors: readonly string[];
	licenses: readonly string[];
	/** Web addresses, and paths in the site of the credits that came with it. */
	urls: readonly string[];
};

const HEADER = "filename,notes,authors,licenses,urls";

const CC = "https://creativecommons.org";
const GNU = "https://www.gnu.org/licenses";
const OGA_BY = "https://static.opengameart.org/OGA-BY-3.0.txt";

/** Where to read each licence, by the name that the credits give it. */
export const LICENSE_TEXTS: ReadonlyMap<string, string> = new Map([
	["CC0", `${CC}/publicdomain/zero/1.0/`],
	["CC-BY 3.0", `${CC}/licenses/by/3.0/`],
	["CC-BY 4.0", `${CC}/licenses/by/4.0/`],
	["CC-BY-SA 3.0", `${CC}/licenses/by-sa/3.0/`],
	["CC-BY-SA 4.0", `${CC}/licenses/by-sa/4.0/`],
	["GPL 2.0", `${GNU}/old-licenses/gpl-2.0.html`],
	["GPL 3.0", `${GNU}/gpl-3.0.html`],
	["MIT", "https://opensource.org/license/mit"],
	["OGA-BY 3.0", OGA_BY],
	["OGA-BY 3.0+", OGA_BY],
	["OFL 1.1", "https://openfontlicense.org/open-font-license-official-text/"],
]);

const isWebAddress = (url: string) => /^https?:\/\//.test(url);

/** Finds a path in the site from one that is relative to a folder in it. */
const fromFolder = (folder: string, path: string) => {
	const parts = folder.split("/");
	for (const part of path.split("/")) {
		if (part === "..") parts.pop();
		else parts.push(part);
	}
	return parts.join("/");
};

/** The rows of a CSV file. A field may be in double quotes, with "" for one. */
const rowsOf = (csv: string) => {
	const rows: string[][] = [];
	let row: string[] = [];
	const text = csv.trimEnd();
	const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/y;
	for (;;) {
		const start = field.lastIndex;
		const match = field.exec(text);
		if (!match) throw new Error(`Broken CSV at: ${text.slice(start, start + 60)}`);
		row.push(match[1]?.replaceAll('""', '"') ?? match[2] ?? "");
		if (match[3] === ",") continue;
		rows.push(row);
		row = [];
		if (match[3] === "") return rows;
	}
};

const listOf = (field: string) =>
	field
		.split(",")
		.map((value) => value.trim())
		.filter(Boolean);

/** Reads a `CREDITS.csv`. `folder` is its own folder in the site. */
export const parseCredits = (folder: string, csv: string): Credit[] => {
	const [header, ...rows] = rowsOf(csv);
	if (header?.join() !== HEADER) {
		throw new Error(`${folder}/CREDITS.csv has to start with: ${HEADER}`);
	}
	return rows.map((row) => {
		const [filename, notes, authors, licenses, urls] = row;
		if (!filename || row.length !== 5) {
			throw new Error(`Broken row in ${folder}/CREDITS.csv: ${row.join()}`);
		}
		return {
			path: fromFolder(folder, filename),
			folder,
			notes: notes ?? "",
			authors: listOf(authors ?? ""),
			licenses: listOf(licenses ?? ""),
			urls: listOf(urls ?? "").map((url) =>
				isWebAddress(url) ? url : fromFolder(folder, url),
			),
		};
	});
};

/** Some files with the same authors, licences and links. */
export type CreditGroup = Pick<Credit, "authors" | "licenses" | "urls"> & {
	/** What the files are, by their folders or names. */
	title: string;
	/** The paths of the files, by what their notes say. */
	files: ReadonlyMap<string, readonly string[]>;
	fileCount: number;
};

export type CreditSection = { title: string; groups: CreditGroup[] };

/** Folders whose name says too little. Others go by their own name. */
const SECTION_TITLES = new Map([
	["assets", "Everything else"],
	["assets/lpc", "Characters, minions and buildings"],
	["assets/ui", "Screens and icons"],
]);

const sectionTitle = (folder: string) => {
	const name = folder.slice(folder.lastIndexOf("/") + 1).replaceAll("_", " ");
	return (
		SECTION_TITLES.get(folder) ?? name.charAt(0).toUpperCase() + name.slice(1)
	);
};

const groupBy = <Item>(items: readonly Item[], keyOf: (item: Item) => string) => {
	const groups = new Map<string, Item[]>();
	for (const item of items) {
		const key = keyOf(item);
		const group = groups.get(key);
		if (group) group.push(item);
		else groups.set(key, [item]);
	}
	return groups;
};

const makersOf = ({ authors, licenses, urls }: Credit) =>
	JSON.stringify([authors, licenses, urls]);

const folderOf = ({ path }: Credit) => path.slice(0, path.lastIndexOf("/"));

/** A title with more names than this would be too long to read. */
const MOST_NAMES = 6;

/**
 * Names files by their folders, such as "armour: bronze, gold", unless a folder
 * also holds files with other credits, or is the one of the `CREDITS.csv`. Many
 * different names become a number, because the files are listed below anyway.
 */
const groupTitle = (group: readonly Credit[], section: readonly Credit[]) => {
	const makers = group[0] && makersOf(group[0]);
	const names = new Map<string, Set<string>>();
	for (const credit of group) {
		const folder = folderOf(credit);
		const isShared =
			folder === credit.folder ||
			!folder.startsWith(credit.folder) ||
			section.some(
				(other) => folderOf(other) === folder && makersOf(other) !== makers,
			);
		const name = isShared
			? credit.path.slice(credit.path.lastIndexOf("/") + 1)
			: folder.slice(credit.folder.length + 1);
		const [layer = name, ...item] = name.split("/");
		const items = names.get(layer) ?? new Set();
		if (item.length > 0) items.add(item.join("/"));
		names.set(layer, items);
	}
	if (names.size > MOST_NAMES) return `${group.length} files`;
	return [...names]
		.map(([layer, items]) =>
			items.size > 0 ? `${layer}: ${[...items].join(", ")}` : layer,
		)
		.join("; ");
};

/** Puts files together that share their credits, in one section per folder. */
export const groupCredits = (credits: readonly Credit[]): CreditSection[] =>
	[...groupBy(credits, ({ folder }) => folder)]
		// The folder around the others comes last.
		.sort(([a], [b]) => Number(a === "assets") - Number(b === "assets"))
		.map(([folder, section]) => ({
			title: sectionTitle(folder),
			groups: [...groupBy(section, makersOf).values()].flatMap((group) => {
				const [first] = group;
				if (!first) return [];
				const { authors, licenses, urls } = first;
				const files = new Map(
					[...groupBy(group, ({ notes }) => notes)].map(([notes, same]) => [
						notes,
						same.map(({ path }) => path),
					]),
				);
				return {
					title: groupTitle(group, section),
					authors,
					licenses,
					urls,
					files,
					fileCount: group.length,
				};
			}),
		}));

/** The address and a readable name of a link in the credits. */
export const linkOf = (url: string) => {
	if (!isWebAddress(url)) {
		const name = url.slice(url.lastIndexOf("/") + 1);
		return { href: encodeURI(url), name: `${name} (kept with the files)` };
	}
	const { hostname, pathname } = new URL(url);
	const page = pathname.split("/").filter(Boolean).at(-1);
	const name = page && decodeURIComponent(page).replaceAll("-", " ");
	return { href: url, name: name ? `${name} (${hostname})` : hostname };
};
