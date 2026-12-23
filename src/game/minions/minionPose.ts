import { minionAttackSteps } from "../../sim/minions";
import type { MinionState } from "../../sim/state";
import { facings } from "../characters/animations";
import { facingOf } from "../characters/pose";
import { minionSheet } from "./minionSheets";

/** The columns of a sheet, back and forth. */
const LOOP = [0, 1, 2, 1] as const;
/** Frames a second. */
const LOOP_RATE = 6;

/** How far a minion jumps at its enemy, or back from its own shot, in pixels. */
const LUNGE = { melee: 9, ranged: -5 };
/** Which part of the time between two attacks that takes. */
const LUNGE_TIME = 0.3;

/**
 * Which frame of its sheet shows a minion, and how far from its position.
 * `now` is the time in the match, in seconds.
 */
export const minionPose = (
	{ id, team, kind, aim, cooldown }: MinionState,
	now: number,
) => {
	const { columns } = minionSheet(kind, team);
	// Each one starts somewhere else, so that a wave doesn't move as one.
	const column = LOOP[(Math.floor(now * LOOP_RATE) + id) % LOOP.length] ?? 0;
	const row = facings.indexOf(facingOf(aim));

	const sinceAttack = 1 - cooldown / minionAttackSteps(kind);
	const lunge =
		sinceAttack < LUNGE_TIME
			? Math.sin((sinceAttack / LUNGE_TIME) * Math.PI) * LUNGE[kind]
			: 0;
	return {
		frame: row * columns + column,
		x: Math.cos(aim) * lunge,
		y: Math.sin(aim) * lunge,
	};
};
