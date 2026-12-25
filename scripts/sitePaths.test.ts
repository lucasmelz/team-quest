import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	findRootAbsolutePaths,
	findRootAbsolutePathsUnder,
	listSiteFiles,
} from "./sitePaths.ts";

const root = join(import.meta.dirname, "..");

describe("findRootAbsolutePaths", () => {
	const publicFiles = ["assets/logo.png", "favicon.png"];

	it("flags a listed file referenced from the domain root", () => {
		const text = [
			'load.image("logo", "/assets/logo.png")',
			"background: url(/assets/logo.png);",
			'<link rel="icon" href="/favicon.png" />',
		].join("\n");

		expect(findRootAbsolutePaths(text, publicFiles)).toEqual([
			"/assets/logo.png",
			"/assets/logo.png",
			"/favicon.png",
		]);
	});

	it("accepts relative paths, other hosts and unlisted files", () => {
		const text = [
			'load.image("logo", "assets/logo.png")',
			'<link rel="icon" href="./favicon.png" />',
			'<img src="https://example.com/favicon.png" />',
			'<script type="module" src="/src/main.tsx"></script>',
		].join("\n");

		expect(findRootAbsolutePaths(text, publicFiles)).toEqual([]);
	});
});

describe("listSiteFiles", () => {
	it("lists files under a folder as paths relative to it", () => {
		const files = listSiteFiles(join(root, "public"));

		expect(files).toContain("favicon.png");
		expect(files).toContain("assets/ui/road.png");
	});
});

describe("app sources", () => {
	it("reference public files only by relative path, so the site works from a sub-path", () => {
		const publicFiles = listSiteFiles(join(root, "public"));

		const offenders = [
			...findRootAbsolutePaths(
				readFileSync(join(root, "index.html"), "utf8"),
				publicFiles,
			).map((path) => `index.html: ${path}`),
			...findRootAbsolutePathsUnder(
				join(root, "src"),
				/\.(tsx?|jsx?|css)$/,
				publicFiles,
			).map((offender) => `src/${offender}`),
		];

		expect(offenders).toEqual([]);
	});
});
