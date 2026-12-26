import { useEffect } from "react";

/** What TypeScript takes for granted. Older browsers don't have it. */
type MaybeWakeLock = { wakeLock?: Navigator["wakeLock"] };

/**
 * Keeps the phone's screen on until the result is called. Never fails: where the
 * browser can't or won't, the screen turns off as usual.
 */
export const keepScreenOn = (): (() => void) => {
	let wanted = true;
	let held: WakeLockSentinel | undefined;
	const isHeld = () => held !== undefined && !held.released;

	const ask = async () => {
		if (isHeld() || document.visibilityState !== "visible") return;
		try {
			const lock = await (navigator as MaybeWakeLock).wakeLock?.request("screen");
			// The player may have left by now, or another request was faster.
			if (!wanted || isHeld()) await lock?.release();
			else held = lock;
		} catch {
			// Such as with a low battery. It asks again below.
		}
	};
	const onChange = () => void ask();

	// The browser lets go of it whenever the player goes to another app.
	document.addEventListener("visibilitychange", onChange);
	// Some browsers only allow it after a tap, which a refresh takes away.
	window.addEventListener("click", onChange);
	void ask();
	return () => {
		wanted = false;
		document.removeEventListener("visibilitychange", onChange);
		window.removeEventListener("click", onChange);
		held?.release().catch(() => {});
	};
};

/** Keeps the phone's screen on for as long as it is wanted. */
export const useScreenOn = (wanted: boolean) =>
	useEffect(() => (wanted ? keepScreenOn() : undefined), [wanted]);
