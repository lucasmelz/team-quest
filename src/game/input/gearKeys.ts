import type { GearSlot } from "../../sim/state";

/** The key that buys the next tier of each slot, and Phaser's name for it. */
export const GEAR_KEYS = {
	weapon: { label: "1", code: "ONE" },
	armour: { label: "2", code: "TWO" },
	boots: { label: "3", code: "THREE" },
} as const satisfies Record<GearSlot, { label: string; code: string }>;
