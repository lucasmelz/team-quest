import type { SoundName } from "../src/game/sound/sounds.ts";
import { createRandom } from "../src/sim/random.ts";

// Every sound effect of the game, made from sine waves and noise. The same code
// always gives the same sounds. `npm run sounds` writes them to files.

/** Samples per second. It leaves out what is above 8 kHz, which sounds softer. */
export const SAMPLE_RATE = 16_000;

/** The highest sample of every sound. The game makes some of them quieter. */
const PEAK = 0.8;

/** From the start of an attack to its hit or shot in the game, in seconds. */
const HIT = 0.23;

/** What every part of a sound has. Times are in seconds. */
type Part = {
	/** When it starts. */
	at?: number;
	seconds: number;
	volume: number;
	/** How long it takes to get loud. After that, it fades away. */
	attack?: number;
	/** How fast it fades: 1 is evenly, and more is faster at first. */
	fade?: number;
};
/** In Hz. With two of them, it glides from the first to the second. */
type Pitch = number | readonly [from: number, to: number];

/** Puts a sound together from parts that can overlap. */
type Mixer = {
	/**
	 * A tone, with overtones: how loud each multiple of its pitch is. `wobble` is
	 * a vibrato: how much of the pitch it changes, 6 times a second.
	 */
	tone: (
		part: Part & {
			pitch: Pitch;
			overtones?: readonly (readonly [multiple: number, volume: number])[];
			wobble?: number;
		},
	) => void;
	/** Noise around a pitch. A smaller `width` sounds more like a tone. */
	noise: (part: Part & { pitch: Pitch; width?: number }) => void;
	random: () => number;
};

const TAU = Math.PI * 2;

const pitchAt = (pitch: Pitch, done: number) =>
	typeof pitch === "number"
		? pitch
		: pitch[0] * (pitch[1] / pitch[0]) ** done;

/** How loud a part is, from silence to silence, so that it never clicks. */
const loudness = ({ seconds, attack = 0.004, fade = 3 }: Part, time: number) =>
	time < attack
		? time / attack
		: Math.max(1 - (time - attack) / (seconds - attack), 0) ** fade;

const createMixer = (samples: Float64Array, random: () => number): Mixer => {
	/** Adds one part, whose own samples come from `next`. */
	const add = (part: Part, next: (time: number, done: number) => number) => {
		const { at = 0, seconds, volume } = part;
		const start = Math.round(at * SAMPLE_RATE);
		const count = Math.round(seconds * SAMPLE_RATE);
		for (let index = 0; index < count; index++) {
			const time = index / SAMPLE_RATE;
			const sample = next(time, time / seconds) * loudness(part, time) * volume;
			// A part that is longer than the sound would end with a click.
			if (start + index >= samples.length) throw new Error("The sound is too short");
			samples[start + index] = (samples[start + index] ?? 0) + sample;
		}
	};

	return {
		random,
		tone: ({ pitch, overtones = [[1, 1]], wobble = 0, ...part }) => {
			let turns = 0;
			add(part, (time, done) => {
				const now = pitchAt(pitch, done) * (1 + wobble * Math.sin(TAU * 6 * time));
				turns += now / SAMPLE_RATE;
				let sum = 0;
				for (const [multiple, volume] of overtones) {
					// Higher ones would come out as other tones.
					if (now * multiple > SAMPLE_RATE / 2) continue;
					sum += Math.sin(TAU * turns * multiple) * volume;
				}
				return sum;
			});
		},
		noise: ({ pitch, width = 1, ...part }) => {
			// A state-variable filter, which stays stable while its pitch glides.
			let [low, band] = [0, 0];
			add(part, (_, done) => {
				const g = Math.tan((Math.PI * pitchAt(pitch, done)) / SAMPLE_RATE);
				const high =
					(random() * 2 - 1 - (width + g) * band - low) / (1 + g * (g + width));
				const middle = g * high + band;
				band = g * high + middle;
				const lowest = g * middle + low;
				low = g * middle + lowest;
				// A narrow band lets less through, so this evens it out.
				return middle * Math.sqrt(width) * 1.5;
			});
		},
	};
};

/** Overtones that sound like a small bell, a coin or a shield. */
const METAL = [
	[1, 1],
	[2.76, 0.45],
	[5.4, 0.2],
] as const;
const GLASS = [
	[1, 1],
	[3.01, 0.25],
] as const;
/** A soft horn. */
const HORN = [
	[1, 1],
	[2, 0.5],
	[3, 0.3],
	[4, 0.12],
	[5, 0.06],
] as const;
/** A plucked string. */
const STRING = [
	[1, 1],
	[2, 0.6],
	[3, 0.35],
	[4, 0.15],
] as const;

const NOTES = { C4: 262, Eb4: 311, F4: 349, G4: 392, C5: 523, E5: 659, G5: 784, C6: 1047 };

/** Drawing a bow for as long as the Hero does, and how it creaks. */
const draw = ({ noise }: Mixer) =>
	noise({
		seconds: HIT,
		pitch: [260, 620],
		width: 0.15,
		volume: 0.4,
		attack: 0.15,
		fade: 1,
	});

/** What a low blow or a fall sounds like. */
const thump = (
	{ tone, noise }: Mixer,
	{ at = 0, pitch, volume }: { at?: number; pitch: number; volume: number },
) => {
	tone({ at, seconds: 0.16, pitch: [pitch * 2, pitch * 0.8], volume, fade: 2 });
	noise({ at, seconds: 0.07, pitch: pitch * 6, volume: volume * 0.5 });
};

type Recipe = {
	seconds: number;
	/** What the file is of, for the list of credits. */
	about: string;
	play: (mixer: Mixer) => void;
};

const recipes: Record<SoundName, Recipe> = {
	swing: {
		seconds: 0.36,
		about: "a sword cuts through the air",
		play: ({ noise, tone }) => {
			noise({ at: 0.06, seconds: 0.28, pitch: [500, 2200], width: 0.6, volume: 1, attack: 0.15, fade: 1.5 });
			noise({ at: 0.12, seconds: 0.2, pitch: [2600, 1200], width: 0.4, volume: 0.4, attack: 0.08, fade: 2 });
			tone({ at: 0.15, seconds: 0.2, pitch: 1900, overtones: METAL, volume: 0.05, attack: 0.03 });
		},
	},
	bow: {
		seconds: 0.45,
		about: "a bow is drawn and shoots",
		play: (mixer) => {
			draw(mixer);
			mixer.tone({ at: HIT, seconds: 0.2, pitch: [240, 170], overtones: STRING, volume: 0.6 });
			mixer.noise({ at: HIT, seconds: 0.18, pitch: [2400, 900], volume: 0.7, fade: 2 });
		},
	},
	bolt: {
		seconds: 0.5,
		about: "magic gathers and flies off",
		play: ({ tone, noise }) => {
			tone({ seconds: HIT + 0.02, pitch: [420, 880], overtones: GLASS, wobble: 0.03, volume: 0.25, attack: 0.18, fade: 1 });
			tone({ at: HIT, seconds: 0.25, pitch: [1150, 380], overtones: GLASS, volume: 0.8 });
			noise({ at: HIT, seconds: 0.2, pitch: [2600, 900], width: 0.5, volume: 0.35 });
		},
	},
	"hero-hit": {
		seconds: 0.18,
		about: "a blow against someone in armour",
		play: (mixer) => {
			thump(mixer, { pitch: 85, volume: 1 });
			mixer.noise({ seconds: 0.12, pitch: [1400, 700], width: 0.8, volume: 0.7 });
			mixer.tone({ seconds: 0.12, pitch: 740, overtones: METAL, volume: 0.08 });
		},
	},
	"minion-hit": {
		seconds: 0.12,
		about: "a soft blow against something small",
		play: ({ tone, noise }) => {
			tone({ seconds: 0.1, pitch: [300, 130], volume: 1 });
			noise({ seconds: 0.06, pitch: 700, volume: 0.6 });
		},
	},
	"building-hit": {
		seconds: 0.2,
		about: "a blow against a stone wall",
		play: ({ tone, noise }) => {
			tone({ seconds: 0.12, pitch: 185, overtones: [[1, 1], [2.3, 0.5], [3.9, 0.3]], volume: 0.7, fade: 4 });
			noise({ seconds: 0.18, pitch: [1700, 600], width: 1.2, volume: 0.7, fade: 4 });
		},
	},
	charge: {
		seconds: 0.45,
		about: "someone in armour storms ahead",
		play: (mixer) => {
			mixer.noise({ seconds: 0.4, pitch: [350, 1500], width: 0.8, volume: 0.9, attack: 0.2, fade: 1.5 });
			for (const at of [0, 0.09, 0.18]) thump(mixer, { at, pitch: 75, volume: 0.6 });
			mixer.tone({ seconds: 0.4, pitch: [110, 220], overtones: HORN, volume: 0.3, attack: 0.15 });
		},
	},
	guard: {
		seconds: 0.55,
		about: "a shield goes up and rings",
		play: (mixer) => {
			thump(mixer, { pitch: 110, volume: 0.4 });
			mixer.tone({ seconds: 0.55, pitch: 523, overtones: METAL, volume: 0.45, attack: 0.012 });
			mixer.tone({ at: 0.05, seconds: 0.48, pitch: 784, overtones: GLASS, volume: 0.35, attack: 0.03 });
		},
	},
	volley: {
		seconds: 0.55,
		about: "a bow is drawn and shoots five arrows",
		play: (mixer) => {
			draw(mixer);
			for (let arrow = 0; arrow < 5; arrow++) {
				const at = HIT + arrow * 0.018;
				mixer.tone({ at, seconds: 0.18, pitch: [210 + arrow * 22, 160 + arrow * 14], overtones: STRING, volume: 0.3 });
				mixer.noise({ at, seconds: 0.2, pitch: [2600 - arrow * 200, 800], width: 0.7, volume: 0.35, fade: 2 });
			}
		},
	},
	roll: {
		seconds: 0.36,
		about: "someone rolls over the ground",
		play: (mixer) => {
			mixer.noise({ seconds: 0.32, pitch: [900, 280], width: 0.8, volume: 0.9, attack: 0.08, fade: 1.5 });
			thump(mixer, { at: 0.05, pitch: 90, volume: 0.45 });
			thump(mixer, { at: 0.19, pitch: 75, volume: 0.6 });
		},
	},
	fireball: {
		seconds: 0.65,
		about: "a fire flares up and flies off",
		play: ({ noise, tone, random }) => {
			noise({ seconds: HIT + 0.04, pitch: [250, 700], width: 0.8, volume: 0.5, attack: 0.2, fade: 1 });
			for (let spark = 0; spark < 7; spark++) {
				noise({ at: random() * 0.4, seconds: 0.03, pitch: 1500 + random() * 1500, volume: 0.25, attack: 0.002 });
			}
			noise({ at: HIT, seconds: 0.4, pitch: [1100, 260], volume: 1, attack: 0.02, fade: 2 });
			tone({ at: HIT, seconds: 0.32, pitch: [230, 90], volume: 0.6, attack: 0.01 });
		},
	},
	explosion: {
		seconds: 0.75,
		about: "a ball of fire bursts",
		play: ({ noise, tone, random }) => {
			tone({ seconds: 0.45, pitch: [130, 38], volume: 1, attack: 0.006, fade: 2 });
			noise({ seconds: 0.7, pitch: [1300, 130], width: 1.6, volume: 0.9, attack: 0.006 });
			for (let spark = 0; spark < 9; spark++) {
				noise({ at: 0.1 + random() * 0.5, seconds: 0.035, pitch: 900 + random() * 1600, volume: 0.13, attack: 0.002 });
			}
		},
	},
	frost: {
		seconds: 0.7,
		about: "ice spreads and tinkles",
		play: ({ noise, tone }) => {
			noise({ seconds: 0.5, pitch: [3200, 1100], width: 0.5, volume: 0.5, attack: 0.03, fade: 2 });
			for (const [index, pitch] of [2093, 1568, 1760, 1319, 1047].entries()) {
				tone({ at: index * 0.055, seconds: 0.4, pitch, overtones: GLASS, volume: 0.3 });
			}
		},
	},
	"hero-death": {
		seconds: 0.75,
		about: "someone falls to the ground",
		play: (mixer) => {
			mixer.tone({ seconds: 0.5, pitch: [370, 120], overtones: HORN, wobble: 0.03, volume: 0.6, attack: 0.02, fade: 1.5 });
			thump(mixer, { at: 0.38, pitch: 70, volume: 1 });
			thump(mixer, { at: 0.52, pitch: 60, volume: 0.5 });
		},
	},
	"minion-death": {
		seconds: 0.24,
		about: "something small pops",
		play: ({ tone, noise }) => {
			tone({ seconds: 0.12, pitch: [260, 620], volume: 0.8, attack: 0.02 });
			tone({ at: 0.09, seconds: 0.14, pitch: [420, 110], volume: 0.8 });
			noise({ at: 0.09, seconds: 0.08, pitch: 900, volume: 0.6 });
		},
	},
	purchase: {
		seconds: 0.5,
		about: "two coins",
		play: ({ tone, noise }) => {
			noise({ seconds: 0.03, pitch: 3000, volume: 0.25, attack: 0.002 });
			tone({ seconds: 0.25, pitch: 1175, overtones: METAL, volume: 0.6 });
			tone({ at: 0.09, seconds: 0.4, pitch: 1568, overtones: METAL, volume: 0.7 });
		},
	},
	"tower-fall": {
		seconds: 1.15,
		about: "a stone tower falls down",
		play: (mixer) => {
			const { noise, tone, random } = mixer;
			tone({ seconds: 0.9, pitch: [95, 36], volume: 0.8, attack: 0.01, fade: 2 });
			noise({ seconds: 1.1, pitch: [700, 140], width: 1.5, volume: 0.9, attack: 0.03, fade: 1.8 });
			for (let stone = 0; stone < 9; stone++) {
				const at = 0.06 + stone * 0.09 + random() * 0.06;
				thump(mixer, { at, pitch: 80 + random() * 90, volume: 0.5 - stone * 0.04 });
			}
		},
	},
	"core-fall": {
		seconds: 1.4,
		about: "a magic stone bursts and fades",
		play: (mixer) => {
			const { noise, tone, random } = mixer;
			tone({ seconds: 1.2, pitch: [110, 30], volume: 1, attack: 0.008, fade: 2 });
			noise({ seconds: 1.35, pitch: [1100, 110], width: 1.6, volume: 0.9, attack: 0.01, fade: 2 });
			for (const [index, pitch] of [1047, 784, 622, 466].entries()) {
				tone({ at: 0.05 + index * 0.13, seconds: 0.8, pitch: [pitch, pitch * 0.7], overtones: GLASS, volume: 0.2 });
			}
			for (let stone = 0; stone < 6; stone++) {
				thump(mixer, { at: 0.2 + stone * 0.13 + random() * 0.08, pitch: 70 + random() * 60, volume: 0.35 });
			}
		},
	},
	win: {
		seconds: 1.35,
		about: "a fanfare that goes up",
		play: ({ tone }) => {
			const { G4, C5, E5, G5 } = NOTES;
			for (const [index, pitch] of [G4, C5, E5].entries()) {
				tone({ at: index * 0.13, seconds: 0.25, pitch, overtones: HORN, volume: 0.6, attack: 0.02, fade: 1 });
			}
			for (const pitch of [C5, E5, G5]) {
				tone({ at: 0.4, seconds: 0.93, pitch, overtones: HORN, volume: 0.4, attack: 0.03, fade: 1.5 });
			}
		},
	},
	defeat: {
		seconds: 1.4,
		about: "a slow tune that goes down",
		play: ({ tone }) => {
			const { C4, Eb4, F4, G4 } = NOTES;
			for (const [index, pitch] of [G4, F4, Eb4].entries()) {
				tone({ at: index * 0.2, seconds: 0.32, pitch, overtones: HORN, volume: 0.6, attack: 0.03, fade: 1 });
			}
			for (const pitch of [C4 / 2, C4, Eb4]) {
				tone({ at: 0.62, seconds: 0.76, pitch, overtones: HORN, volume: 0.45, attack: 0.04, fade: 1.5 });
			}
		},
	},
	draw: {
		seconds: 1.05,
		about: "a short tune that ends where it began",
		play: ({ tone }) => {
			const { C4, F4, G4 } = NOTES;
			for (const [index, pitch] of [G4, F4].entries()) {
				tone({ at: index * 0.2, seconds: 0.32, pitch, overtones: HORN, volume: 0.6, attack: 0.025, fade: 1 });
			}
			for (const pitch of [C4, G4]) {
				tone({ at: 0.4, seconds: 0.63, pitch, overtones: HORN, volume: 0.5, attack: 0.03, fade: 1.5 });
			}
		},
	},
};

const HEADER_BYTES = 44;

/** A WAV file with one channel and 16 bits for each sample. */
const wavOf = (samples: Float64Array): Buffer => {
	const file = Buffer.alloc(HEADER_BYTES + samples.length * 2);
	file.write("RIFF", 0, "latin1");
	file.writeUInt32LE(file.length - 8, 4);
	file.write("WAVEfmt ", 8, "latin1");
	file.writeUInt32LE(16, 16);
	// Plain samples, one channel.
	file.writeUInt16LE(1, 20);
	file.writeUInt16LE(1, 22);
	file.writeUInt32LE(SAMPLE_RATE, 24);
	file.writeUInt32LE(SAMPLE_RATE * 2, 28);
	file.writeUInt16LE(2, 32);
	file.writeUInt16LE(16, 34);
	file.write("data", 36, "latin1");
	file.writeUInt32LE(samples.length * 2, 40);
	samples.forEach((sample, index) =>
		file.writeInt16LE(Math.round(sample * 0x7fff), HEADER_BYTES + index * 2),
	);
	return file;
};

const makeSound = (name: string, { seconds, play }: Recipe) => {
	const samples = new Float64Array(Math.round(seconds * SAMPLE_RATE));
	// From the name, so that a new sound leaves the others as they are.
	const seed = [...name].reduce(
		(sum, letter) => Math.imul(sum, 31) + letter.charCodeAt(0),
		0,
	);
	play(createMixer(samples, createRandom(seed)));
	const highest = samples.reduce((most, each) => Math.max(most, Math.abs(each)), 0);
	return wavOf(samples.map((sample) => (sample / highest) * PEAK));
};

/** In the form of the lists that the LPC character generator makes. */
const creditsOf = (sounds: readonly (readonly [string, Recipe])[]) => {
	const rows = sounds.map(([name, { about }]) =>
		[
			`${name}.wav`,
			`${about}, made by scripts/make-sounds.ts`,
			"Team Quest contributors",
			"MIT",
			"https://github.com/lucasmelz/team-quest",
		]
			.map((field) => `"${field}"`)
			.join(","),
	);
	return `${["filename,notes,authors,licenses,urls", ...rows].join("\n")}\n`;
};

/** Every file for `public/assets/sounds/`, by its name. */
export const makeSoundFiles = (): Map<string, Buffer> => {
	const sounds = Object.entries(recipes);
	return new Map([
		...sounds.map(
			([name, recipe]) => [`${name}.wav`, makeSound(name, recipe)] as const,
		),
		["CREDITS.csv", Buffer.from(creditsOf(sounds))] as const,
	]);
};
