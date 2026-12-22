// Run after `npm run build`. Fails when the built site in dist/ references one
// of its own files from the domain root, which breaks it under a sub-path such
// as GitHub Pages' /team-quest/. Catches both a root-absolute path in the app
// and a Vite `base` that is not relative.
import { join } from "node:path";
import { findRootAbsolutePathsUnder, listSiteFiles } from "./sitePaths.ts";

const dist = join(import.meta.dirname, "..", "dist");
const problems = findRootAbsolutePathsUnder(
	dist,
	/\.(html|js|css)$/,
	listSiteFiles(dist),
);

if (problems.length > 0) {
	console.error(
		"These root-absolute paths break the site when it is served from a sub-path:",
	);
	for (const problem of problems) console.error(`  dist/${problem}`);
	process.exit(1);
}
console.log("dist/ references its files only by relative path.");
