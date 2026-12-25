/**
 * Every sound effect, and how loud it is next to the others, from 0 to 1. Its
 * file is `public/assets/sounds/<name>.wav`, or it has several, as `takes` says.
 * All files peak at the same level, so this is the only place that says how loud
 * a sound is.
 */
export const soundVolumes = {
	// Attacks of Heroes. Each file waits for the moment of the hit or shot itself.
	swing: 0.32,
	bow: 0.45,
	bolt: 0.3,
	// Hits, by whom they hurt.
	"hero-hit": 0.35,
	"minion-hit": 0.28,
	"building-hit": 0.4,
	// Abilities, with the same names as in the rules.
	charge: 0.6,
	guard: 0.5,
	volley: 0.55,
	roll: 0.45,
	fireball: 0.55,
	explosion: 0.75,
	frost: 0.4,
	"hero-death": 0.6,
	"minion-death": 0.3,
	purchase: 0.35,
	"tower-fall": 0.9,
	"core-fall": 0.9,
	win: 0.5,
	defeat: 0.6,
	draw: 0.55,
} as const satisfies Record<string, number>;

export type SoundName = keyof typeof soundVolumes;

export const SOUND_NAMES = Object.keys(soundVolumes) as SoundName[];

/**
 * The sounds with more than one file, and how many: `<name>-01.wav`,
 * `<name>-02.wav` and so on. They take turns.
 */
const takes: Partial<Record<SoundName, number>> = { "hero-hit": 3 };

/** The files of a sound, without the ending. */
export const filesOf = (name: SoundName): string[] => {
	const count = takes[name];
	if (!count) return [name];
	return Array.from(
		{ length: count },
		(_, index) => `${name}-${String(index + 1).padStart(2, "0")}`,
	);
};

export const SOUND_FILES = SOUND_NAMES.flatMap(filesOf);

/** Says which file of a sound to play next, so that none comes twice in a row. */
export const createTurns = () => {
	const played = new Map<SoundName, number>();
	return (name: SoundName): string => {
		const files = filesOf(name);
		const count = played.get(name) ?? 0;
		played.set(name, count + 1);
		return files[count % files.length] ?? name;
	};
};

/** The key of a file in the game, which is also its path without the ending. */
export const soundKey = (file: string) => `sounds/${file}`;
