import { useEffect } from "react";
import { watchScreen } from "./screen";

/**
 * Lets go of every touch when the player can't mean it any more: after a turn of
 * the phone, on another page or in another app, and while `isBlocked`.
 */
export const useLetGo = (letGo: () => void, isBlocked: boolean) => {
	useEffect(() => {
		if (isBlocked) letGo();
	}, [letGo, isBlocked]);

	useEffect(() => {
		const stopWatching = watchScreen(letGo);
		document.addEventListener("visibilitychange", letGo);
		window.addEventListener("pagehide", letGo);
		window.addEventListener("blur", letGo);
		return () => {
			stopWatching();
			document.removeEventListener("visibilitychange", letGo);
			window.removeEventListener("pagehide", letGo);
			window.removeEventListener("blur", letGo);
			letGo();
		};
	}, [letGo]);
};
