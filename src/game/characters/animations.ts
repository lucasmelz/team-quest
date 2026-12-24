import type { HeroClass, Team } from "../../sim/state";
import { type GearList, itemsOf } from "./gear";

export const facings = ["up", "left", "down", "right"] as const;
export type Facing = (typeof facings)[number];
export type Action = "idle" | "walk" | "slash" | "shoot" | "spellcast" | "hurt";

/** One drawn part of a character. The body is in two, so legs can walk alone. */
export type Layer =
	| "body-legs"
	| "body-torso"
	| "head"
	| "beard"
	| "hair"
	/** A cape has a part behind the body and a part in front of it. */
	| "cape-behind"
	| "cape"
	| "arrow"
	/** What shows of a weapon behind the body. */
	| "weapon-behind"
	| keyof GearList;

/**
 * An image cut into equal frames, with one row for each facing, or a single row
 * that serves them all.
 */
export type SpriteSheet = {
	/** Its path under `assets/` without the extension. Also its texture key. */
	key: string;
	frameSize: number;
	columns: number;
	rows: number;
};

export type CharacterAnimation = {
	sheet: SpriteSheet;
	/** Frame numbers in the sheet. */
	frames: readonly number[];
	/** Frames a second. The pose picks the frames of attacks and falls. */
	loopRate: number;
};

const FRAME_COUNTS: Record<Action, number> = {
	idle: 2,
	walk: 9,
	slash: 6,
	shoot: 13,
	spellcast: 7,
	hurt: 6,
};
const LOOP_RATES: Record<Action, number> = {
	idle: 5,
	walk: 10,
	slash: 0,
	shoot: 0,
	spellcast: 0,
	hurt: 0,
};

/** Sheets that are not cut into 64 px frames without a gap. */
const ODD_SHEETS: Record<string, Partial<SpriteSheet>> = {
	"lpc/weapon/mace/slash": { frameSize: 192 },
	"lpc/weapon/rapier/slash": { frameSize: 192 },
	"lpc/weapon/saber/slash": { frameSize: 192 },
	"lpc/weapon/sword/slash": { frameSize: 128 },
	"lpc/weapon-behind/mace/slash": { frameSize: 192 },
	"lpc/weapon-behind/rapier/slash": { frameSize: 192 },
	"lpc/weapon-behind/saber/slash": { frameSize: 192 },
	"lpc/weapon-behind/sword/slash": { frameSize: 128 },
};
/** Those of the bows have room for more steps than a character takes. */
const BOW_WALK = { frameSize: 128, columns: 13 };
for (const bow of itemsOf("archer", "weapon")) {
	ODD_SHEETS[`lpc/weapon/${bow}/walk`] = BOW_WALK;
	ODD_SHEETS[`lpc/weapon-behind/${bow}/walk`] = BOW_WALK;
}

type Art = { layer: Layer; item: string; folder: string; actions: Action[] };

/**
 * The sheets of each class's gear. A shield, and most weapons, have none for a
 * fall. What has none for standing still uses its first walking frame.
 */
const gearActions: Record<
	HeroClass,
	Partial<Record<keyof GearList | "weapon-behind", Action[]>>
> = {
	knight: {
		legs: ["idle", "walk", "slash", "hurt"],
		feet: ["idle", "walk", "slash", "hurt"],
		armour: ["walk", "slash", "hurt"],
		helmet: ["idle", "walk", "slash", "hurt"],
		shield: ["walk", "slash"],
		weapon: ["walk", "slash"],
		"weapon-behind": ["walk", "slash"],
	},
	archer: {
		legs: ["idle", "walk", "shoot", "hurt"],
		feet: ["idle", "walk", "shoot", "hurt"],
		armour: ["walk", "shoot", "hurt"],
		helmet: ["idle", "walk", "shoot", "hurt"],
		weapon: ["walk", "shoot"],
		"weapon-behind": ["walk", "shoot"],
	},
	mage: {
		// A falling robe is in one piece, as armour.
		legs: ["walk", "spellcast"],
		feet: ["idle", "walk", "spellcast", "hurt"],
		armour: ["walk", "spellcast", "hurt"],
		helmet: ["idle", "walk", "spellcast", "hurt"],
		weapon: ["walk", "spellcast", "hurt"],
		"weapon-behind": ["walk", "spellcast", "hurt"],
	},
};

/** Nothing of a drawn great bow is behind the body. */
const isMissing = (layer: Layer, item: string, action: Action) =>
	layer === "weapon-behind" && item.endsWith("great-bow") && action === "shoot";

/** Items that two classes share are in here twice, which does no harm. */
const gearArt: Art[] = (["knight", "archer", "mage"] as const).flatMap(
	(heroClass) =>
		(
			Object.entries(gearActions[heroClass]) as [
				keyof GearList | "weapon-behind",
				Action[],
			][]
		).flatMap(([layer, actions]) =>
			itemsOf(heroClass, layer === "weapon-behind" ? "weapon" : layer).map(
				(item): Art => ({
					layer,
					item,
					folder: `lpc/${layer}/${item}`,
					actions: actions.filter((action) => !isMissing(layer, item, action)),
				}),
			),
		),
);

/** The Mage has the female body, which none of the others' clothes fit. */
const mageArt: Art[] = [
	{
		layer: "body-torso",
		item: "female",
		folder: "lpc/body-female",
		actions: ["hurt"],
	},
	{
		layer: "body-legs",
		item: "female",
		folder: "lpc/body-female/legs",
		actions: ["idle", "walk", "spellcast"],
	},
	{
		layer: "body-torso",
		item: "female",
		folder: "lpc/body-female/torso",
		actions: ["idle", "walk", "spellcast"],
	},
	{
		layer: "head",
		item: "female",
		folder: "lpc/head-female",
		actions: ["idle", "walk", "spellcast", "hurt"],
	},
	{
		layer: "hair",
		item: "blonde",
		folder: "lpc/hair",
		actions: ["idle", "walk", "spellcast", "hurt"],
	},
];

/** All the art there is, with the actions that have a sheet of their own. */
const allArt: Art[] = [
	...(["blue", "red"] satisfies Team[]).flatMap((team): Art[] =>
		(["cape-behind", "cape"] as const).map((layer) => ({
			layer,
			item: team,
			folder: `lpc/${layer}/${team}`,
			actions: ["walk", "slash", "shoot", "spellcast", "hurt"],
		})),
	),
	// A falling body is in one piece, and stands in for the torso.
	{ layer: "body-torso", item: "male", folder: "lpc/body", actions: ["hurt"] },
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
		actions: ["idle", "walk", "slash", "shoot", "hurt"],
	},
	{
		layer: "beard",
		item: "brown",
		folder: "lpc/beard",
		actions: ["idle", "walk", "slash", "shoot", "hurt"],
	},
	...gearArt,
	{ layer: "arrow", item: "wooden", folder: "lpc/arrow", actions: ["shoot"] },
	...mageArt,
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
				(_, frame) => (row % sheet.rows) * sheet.columns + frame,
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
			rows: action === "hurt" ? 1 : facings.length,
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
