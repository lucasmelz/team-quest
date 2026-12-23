import type { BuildingKind, Team } from "../../sim/state";

type Art = {
	/** Its path under `assets/` without the extension. Also its texture key. */
	key: string;
	/** How tall the image is, which shows the health bar's place. */
	height: number;
};

/** How far the shadow reaches below the ground that a building stands on. */
export const SHADOW = 6;

export const buildingArt = (
	kind: BuildingKind,
	team: Team,
	fallen: boolean,
): Art => {
	const height = fallen ? 118 : kind === "tower" ? 240 : 236;
	return { key: `lpc/building/${kind}${fallen ? "-ruin" : ""}/${team}`, height };
};

/** Every image a building may need, for loading. */
export const allBuildingArt: readonly Art[] = (["tower", "core"] as const).flatMap(
	(kind) =>
		(["blue", "red"] as const).flatMap((team) =>
			[false, true].map((fallen) => buildingArt(kind, team, fallen)),
		),
);
