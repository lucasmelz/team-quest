import { useCallback, useEffect, useState } from "react";

/** A game that is ready within this many ms shows no loading screen at all. */
export const LOADING_DELAY = 200;

/** Follows a game from when its page opens until it has drawn something. */
export const useLoading = () => {
	const [isLate, setIsLate] = useState(false);
	const [isReady, setIsReady] = useState(false);
	const [progress, setProgress] = useState(0);

	useEffect(() => {
		const timer = setTimeout(() => setIsLate(true), LOADING_DELAY);
		return () => clearTimeout(timer);
	}, []);

	return {
		isLoading: isLate && !isReady,
		/** From 0 to 1. */
		progress,
		// Phaser finds more to load on the way, and then starts from less again.
		onProgress: useCallback(
			(share: number) => setProgress((last) => Math.max(last, share)),
			[],
		),
		onReady: useCallback(() => setIsReady(true), []),
	};
};
