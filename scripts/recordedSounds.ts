import type { SoundName } from "../src/game/sound/sounds.ts";

/** A row of the `CREDITS.csv`, without the name of the file. */
export type SoundCredit = {
	notes: string;
	authors: string;
	licenses: string;
	urls: string;
};

/**
 * The sounds that someone recorded or made elsewhere. `npm run sounds` leaves
 * their files as they are, and only writes their credits. Every other sound has
 * a recipe in soundSynthesis.ts.
 */
export const recordedSounds = {
	bolt: {
		notes:
			"The first of the missiles in Magic Missiles from Freesound, from 0.51 s to 0.93 s. Changed: resampled to 16 kHz, mixed down to mono, faded at both ends, and set to the volume of the other sounds.",
		authors: "spookymodem",
		licenses: "CC0",
		urls: "https://freesound.org/people/spookymodem/sounds/249817/",
	},
	volley: {
		notes:
			"The first of the volleys in LongBowVolleys from Freesound, up to 0.85 s. Changed: resampled to 16 kHz, mixed down to mono, faded at both ends, set to the volume of the other sounds, and delayed by 0.23 s to match the shot.",
		authors: "zimbot",
		licenses: "CC-BY 4.0",
		urls: "https://freesound.org/people/zimbot/sounds/231903/",
	},
	bow: {
		notes:
			"Arrow Loose and Flyby from Freesound. Changed: resampled to 16 kHz, cut to 0.44 s with fades, evened out in volume, and delayed by 0.18 s to match the shot.",
		authors: "saturdaysoundguy",
		licenses: "CC0",
		urls: "https://freesound.org/people/saturdaysoundguy/sounds/394180/",
	},
	"hero-hit": {
		notes:
			"hurt_01.mp3, hurt_02.mp3 and hurt_03.mp3 from Hurt Sound Effects. Changed: resampled to 16 kHz, mixed down to mono, faded at both ends, and set to the volume of the other sounds.",
		authors: "EZduzziteh",
		licenses: "CC0",
		urls: "https://opengameart.org/content/hurt-sound-effects",
	},
	"minion-hit": {
		notes:
			"Slime Jump 1 from Freesound. Changed: resampled to 16 kHz, mixed down to mono, cut to 0.32 s with fades, and evened out in volume.",
		authors: "qubodup",
		licenses: "CC0",
		urls: "https://freesound.org/people/qubodup/sounds/751341/",
	},
	explosion: {
		notes:
			"DeathFlash.flac from Yo Frankie!, submitted to OpenGameArt by Lamoot. Changed: resampled to 16 kHz, cut to 1.85 s with a fade, and made a little quieter.",
		authors: "Blender Foundation",
		licenses: "CC-BY 3.0",
		urls: "https://opengameart.org/content/big-explosion",
	},
	frost: {
		notes:
			"freeze.wav from Freeze Spell. Changed: resampled to 16 kHz, mixed down to mono, cut to 1.6 s with fades, and set to the volume of the other sounds.",
		authors: "artisticdude",
		licenses: "CC0",
		urls: "https://opengameart.org/content/freeze-spell-0",
	},
} as const satisfies Partial<Record<SoundName, SoundCredit>>;

export type RecordedSoundName = keyof typeof recordedSounds;

export const isRecorded = (name: SoundName): name is RecordedSoundName =>
	Object.hasOwn(recordedSounds, name);
