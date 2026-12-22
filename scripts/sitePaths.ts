// The site is served from a sub-path on GitHub Pages (`/team-quest/`), so
// its files must be referenced by relative path ("assets/x.png"), never from
// the domain root ("/assets/x.png").
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Every file under `dir`, as a `/`-separated path relative to it. */
export function listSiteFiles(dir: string): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) =>
			relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/"),
		);
}

/**
 * The root-absolute references to `siteFiles` in `text`, in order of
 * appearance. A path counts only when it starts a URL: "https://host/phi.svg"
 * and "./phi.svg" do not count.
 */
export function findRootAbsolutePaths(
	text: string,
	siteFiles: string[],
): string[] {
	if (siteFiles.length === 0) return [];
	const alternatives = [...siteFiles]
		.sort((a, b) => b.length - a.length)
		.map((file) => `/${file}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	const pattern = new RegExp(
		`(?<![\\w.~:/-])(?:${alternatives.join("|")})(?![\\w.~/-])`,
		"g",
	);
	return Array.from(text.matchAll(pattern), (match) => match[0]);
}

/**
 * The root-absolute references to `siteFiles` in every file under `dir` whose
 * name matches `include`, as "file: path" lines with `file` relative to `dir`.
 */
export function findRootAbsolutePathsUnder(
	dir: string,
	include: RegExp,
	siteFiles: string[],
): string[] {
	return listSiteFiles(dir)
		.filter((file) => include.test(file))
		.flatMap((file) =>
			findRootAbsolutePaths(
				readFileSync(join(dir, file), "utf8"),
				siteFiles,
			).map((path) => `${file}: ${path}`),
		);
}
