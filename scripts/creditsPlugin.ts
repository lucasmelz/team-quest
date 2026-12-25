import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { listSiteFiles } from "./sitePaths.ts";

const NAME = "virtual:credits-tables";
/** Vite's mark for a module without a file. */
const ID = `\0${NAME}`;

const publicFolder = join(import.meta.dirname, "..", "public");

/**
 * Makes the module `virtual:credits-tables`: the text of every `CREDITS.csv` in
 * public/, by its path in the site. Vite warns about code that imports files
 * from public/ itself.
 */
export const creditsTables = (): Plugin => ({
	name: "credits-tables",
	resolveId: (id) => (id === NAME ? ID : undefined),
	load(id) {
		if (id !== ID) return;
		const paths = listSiteFiles(publicFolder)
			.filter((path) => path.endsWith("/CREDITS.csv"))
			.sort();
		const tables = paths.map((path) => {
			const file = join(publicFolder, path);
			this.addWatchFile(file);
			return [path, readFileSync(file, "utf8")];
		});
		return `export default ${JSON.stringify(Object.fromEntries(tables))};`;
	},
});
