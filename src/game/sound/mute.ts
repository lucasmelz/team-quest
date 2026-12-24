// Whether this browser plays sounds. It is apart from what plays them, so that
// the start menu can show it without loading Phaser.

const KEY = "team-quest-muted";

/** A browser can turn its storage off, such as in a private window. */
const readMuted = () => {
	try {
		return localStorage.getItem(KEY) === "yes";
	} catch {
		return false;
	}
};

let muted: boolean | undefined;
const listeners = new Set<() => void>();

export const isMuted = () => (muted ??= readMuted());

/** Without storage, it is forgotten when the page closes. */
export const setMuted = (next: boolean) => {
	muted = next;
	try {
		localStorage.setItem(KEY, next ? "yes" : "no");
	} catch {
		// It still counts for now.
	}
	for (const listener of [...listeners]) listener();
};

/** Calls `listener` after every change. Returns a way to stop that. */
export const onMuteChange = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};
