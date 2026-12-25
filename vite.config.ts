import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { creditsTables } from "./scripts/creditsPlugin.ts";

// https://vite.dev/config/
export default defineConfig({
	// Relative paths, so the build also works from a sub-path such as
	// GitHub Pages' /team-quest/.
	base: "./",
	// Phaser alone is about 1.2 MB. It has its own chunk, loaded with the game.
	build: { chunkSizeWarningLimit: 1500 },
	plugins: [react(), creditsTables()],
	server: {
		// raw_assets/ is a huge local art library, and .claude/ can hold whole
		// copies of the project. Neither is part of the app.
		watch: { ignored: ["**/raw_assets/**", "**/.claude/**"] },
	},
	test: {
		projects: [
			{
				// Pure TypeScript (the simulation, build scripts): `*.test.ts` in
				// Node, no DOM.
				extends: true,
				test: {
					name: "sim",
					environment: "node",
					include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
				},
			},
			{
				// React screens: `*.test.tsx` in happy-dom with Testing Library.
				// Any test that needs a DOM must be a `.tsx` file.
				extends: true,
				test: {
					name: "ui",
					environment: "happy-dom",
					include: ["src/**/*.test.tsx"],
					setupFiles: ["./src/test/setup-ui.ts"],
				},
			},
		],
	},
});
