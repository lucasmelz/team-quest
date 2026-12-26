import { currentScreen } from "./screen";

/** What TypeScript doesn't know, or takes for granted. iPhones have none of it. */
type Lockable = { lock?: (orientation: "landscape") => Promise<void> };

/** Whether the player should be in full screen, also while it is starting. */
let wanted = false;

/**
 * Fills a phone's screen and keeps it sideways, as far as the browser can. Only
 * works right after a tap. Says whether the page is in full screen now, and never
 * fails: every screen also works without.
 */
export const goFullScreen = async (): Promise<boolean> => {
	if (!currentScreen().phone) return false;
	wanted = true;
	try {
		if (!document.fullscreenElement) {
			await document.documentElement.requestFullscreen({ navigationUI: "hide" });
		}
	} catch {
		return false;
	}
	if (!wanted) {
		// The player has already left again.
		await leaveFullScreen();
		return false;
	}
	try {
		await (window.screen.orientation as Lockable).lock?.("landscape");
	} catch {
		// It still says "Turn your phone" when it has to.
	}
	return true;
};

/** Ends full screen, and with it the lock. Never fails either. */
export const leaveFullScreen = async (): Promise<void> => {
	wanted = false;
	try {
		if (document.fullscreenElement) await document.exitFullscreen();
	} catch {
		// It has ended in another way.
	}
};
