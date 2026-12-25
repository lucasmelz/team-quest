// Run with `npm run sounds` after a change in soundSynthesis.ts or
// recordedSounds.ts. Writes every sound effect that has a recipe, and the list
// of all credits, to public/assets/sounds/. Leaves the recorded sounds as they
// are, and removes what the game no longer has.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SOUND_NAMES, filesOf } from "../src/game/sound/sounds.ts";
import { isRecorded } from "./recordedSounds.ts";
import { makeSoundFiles } from "./soundSynthesis.ts";

const folder = join(import.meta.dirname, "..", "public", "assets", "sounds");
const recorded = new Set(
	SOUND_NAMES.filter(isRecorded)
		.flatMap(filesOf)
		.map((file) => `${file}.wav`),
);
mkdirSync(folder, { recursive: true });
for (const name of readdirSync(folder)) {
	if (!recorded.has(name)) rmSync(join(folder, name), { recursive: true });
}
for (const [name, file] of makeSoundFiles()) {
	writeFileSync(join(folder, name), file);
}
console.log(`Wrote the sounds to ${folder}`);
