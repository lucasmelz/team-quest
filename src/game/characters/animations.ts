import { type GearList, gearOptions } from "./gear";

export const facings = ["up", "left", "down", "right"] as const;
export type Facing = (typeof facings)[number];
export type Action = "idle" | "walk" | "slash" | "shoot";

/** One drawn part of a character. The body is in two, so legs can walk alone. */
export type Layer =
	| "body-legs"
	| "body-torso"
	| "head"
	| "beard"
	| "arrow"
	| keyof GearList;

/** An image cut into equal frames, with one row for each facing. */
export type SpriteSheet = {
	/** Its path under `assets/` without the extension. Also its texture key. */
	key: string;
	frameSize: number;
	columns: number;
};

export type CharacterAnimation = {
	sheet: SpriteSheet;
	/** Frame numbers in the sheet. */
	frames: readonly number[];
	/** Frames a second, or null when an attack sets the pace. */
	loopRate: number | null;
};

const FRAME_COUNTS = { idle: 2, walk: 9, slash: 6, shoot: 13 };
const LOOP_RATES = { idle: 5, walk: 10, slash: null, shoot: null };

/** Sheets that are not cut into 64 px frames without a gap. */
const ODD_SHEETS: Record<string, Partial<SpriteSheet>> = {
	"lpc/weapon/mace/slash": { frameSize: 192 },
	"lpc/weapon/rapier/slash": { frameSize: 192 },
	"lpc/weapon/saber/slash": { frameSize: 192 },
	"lpc/weapon/sword/slash": { frameSize: 128 },
	"lpc/bow/walk": { frameSize: 128, columns: 13 },
};

type Art = { layer: Layer; item: string; folder: string; actions: Action[] };

const artFor = (layer: keyof GearList, actions: Action[]): Art[] => {
	const items = new Set<string>([
		...gearOptions.knight[layer],
		...gearOptions.archer[layer],
	]);
	items.delete("bow");
	return [...items].map((item) => ({
		layer,
		item,
		folder: `lpc/${layer}/${item}`,
		actions,
	}));
};

/** All the art there is, with the actions that have a sheet of their own. */
const allArt: Art[] = [
	{
		layer: "body-legs",
		item: "male",
		folder: "lpc/body/legs",
		actions: ["idle", "walk", "slash", "shoot"],
	},
	{
		layer: "body-torso",
		item: "male",
		folder: "lpc/body/torso",
		actions: ["idle", "walk", "slash", "shoot"],
	},
	{
		layer: "head",
		item: "human",
		folder: "lpc/head",
		actions: ["idle", "walk", "slash"],
	},
	{
		layer: "beard",
		item: "brown",
		folder: "lpc/beard",
		actions: ["idle", "walk", "slash"],
	},
	...artFor("legs", ["idle", "walk", "slash", "shoot"]),
	...artFor("feet", ["idle", "walk", "slash", "shoot"]),
	...artFor("armour", ["walk", "slash", "shoot"]),
	...artFor("helmet", ["idle", "walk", "slash"]),
	...artFor("weapon", ["walk", "slash"]),
	...artFor("shield", ["walk", "slash"]),
	{ layer: "weapon", item: "bow", folder: "lpc/bow", actions: ["walk", "shoot"] },
	{ layer: "arrow", item: "wooden", folder: "lpc/arrow", actions: ["shoot"] },
];

const sheetsByKey = new Map<string, SpriteSheet>();
const animations = new Map<string, CharacterAnimation>();

/**
 * Animation names include the item ("armour-gold-walk-down"), so characters in
 * different gear never share one.
 */
const animationName = (
	layer: Layer,
	item: string,
	action: Action,
	facing: Facing,
) => `${layer}-${item}-${action}-${facing}`;

const addAnimations = (
	{ layer, item }: Art,
	action: Action,
	sheet: SpriteSheet,
	frameCount: number,
) => {
	facings.forEach((facing, row) => {
		animations.set(animationName(layer, item, action, facing), {
			sheet,
			frames: Array.from(
				{ length: frameCount },
				(_, frame) => row * sheet.columns + frame,
			),
			loopRate: LOOP_RATES[action],
		});
	});
};

for (const art of allArt) {
	for (const action of art.actions) {
		const key = `${art.folder}/${action}`;
		const sheet = {
			key,
			frameSize: 64,
			columns: FRAME_COUNTS[action],
			...ODD_SHEETS[key],
		};
		sheetsByKey.set(key, sheet);
		addAnimations(art, action, sheet, FRAME_COUNTS[action]);
		// Art without an idle sheet stands still on the first walking frame.
		if (action === "walk" && !art.actions.includes("idle")) {
			addAnimations(art, "idle", sheet, 1);
		}
	}
}

/** Every sheet a character may need, for loading. */
export const characterSheets: readonly SpriteSheet[] = [...sheetsByKey.values()];

/** An animation, or undefined when that item has no art for the action. */
export const findAnimation = (
	layer: Layer,
	item: string,
	action: Action,
	facing: Facing,
) => {
	const name = animationName(layer, item, action, facing);
	const animation = animations.get(name);
	return animation && { name, ...animation };
};
