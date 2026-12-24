// Run with `npm run sounds` after a change in soundSynthesis.ts. Writes every
// sound effect and the list of their credits to public/assets/sounds/, and
// removes what is no longer made.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeSoundFiles } from "./soundSynthesis.ts";

const folder = join(import.meta.dirname, "..", "public", "assets", "sounds");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
for (const [name, file] of makeSoundFiles()) {
	writeFileSync(join(folder, name), file);
}
console.log(`Wrote the sounds to ${folder}`);
