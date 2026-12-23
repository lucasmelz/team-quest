import type { MinionKind, Team } from "../../sim/state";
import { facings } from "../characters/animations";

/** An image with one row for each facing, in the order of `facings`. */
export type MinionSheet = {
	/** Its path under `assets/` without the extension. Also its texture key. */
	key: string;
	columns: number;
	rows: number;
	frameWidth: number;
	frameHeight: number;
};

const ART: Record<MinionKind, { folder: string; frameHeight: number }> = {
	melee: { folder: "lpc/minion/slime", frameHeight: 32 },
	ranged: { folder: "lpc/minion/eyeball", frameHeight: 38 },
};

export const minionSheet = (kind: MinionKind, team: Team): MinionSheet => ({
	key: `${ART[kind].folder}/${team}`,
	columns: 3,
	rows: facings.length,
	frameWidth: 32,
	frameHeight: ART[kind].frameHeight,
});

/** Every sheet a minion may need, for loading. */
export const minionSheets: readonly MinionSheet[] = (
	["melee", "ranged"] as const
).flatMap((kind) =>
	(["blue", "red"] as const).map((team) => minionSheet(kind, team)),
);
