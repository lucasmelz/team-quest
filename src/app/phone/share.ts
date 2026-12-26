import { useState } from "react";

/** Not every browser has a share menu, whatever TypeScript says. */
const canShare = () => typeof navigator.share === "function";

/** Closed without sending, or tapped twice. Neither is a problem. */
const isHarmless = (error: unknown) =>
	error instanceof Error &&
	["AbortError", "InvalidStateError"].includes(error.name);

/**
 * Opens the phone's own share menu with the link to the Room. It is null
 * without such a menu, or once it turns out not to work.
 */
export const useShare = (link: string): (() => void) | null => {
	const [works, setWorks] = useState(canShare);
	if (!works) return null;
	const share = async () => {
		try {
			await navigator.share({ title: "Team Quest", url: link });
		} catch (error) {
			if (isHarmless(error)) return;
			console.error(error);
			setWorks(false);
		}
	};
	return () => void share();
};
