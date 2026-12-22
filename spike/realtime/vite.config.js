import { defineConfig } from "vite";

// Its own config, so the game's build never sees the spike.
export default defineConfig({
	base: "./",
	// The page reloading in the middle of a run would ruin it.
	server: { hmr: false },
});
