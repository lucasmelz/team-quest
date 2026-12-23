import { STEPS_PER_SECOND } from "../../sim/time";

/** The time since the start of a match, as the timer shows it, such as 4:07. */
export const formatMatchTime = (step: number) => {
	const seconds = Math.floor(step / STEPS_PER_SECOND);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * The step of a time such as 11:50, or 0 if it is no time. It is for starting a
 * practice match late.
 */
export const stepOfTime = (time: string | null) => {
	const [, minutes, seconds] = /^(\d{1,2}):([0-5]\d)$/.exec(time ?? "") ?? [];
	return (Number(minutes ?? 0) * 60 + Number(seconds ?? 0)) * STEPS_PER_SECOND;
};
