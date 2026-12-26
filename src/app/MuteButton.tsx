import { useEffect, useSyncExternalStore } from "react";
import { isMuted, onMuteChange, setMuted } from "../game/sound/mute";
import { SoundIcon } from "./icons";

const toggle = () => setMuted(!isMuted());

/** Whether all sounds are off, and what turns them off or on again. */
export const useMute = () => ({
	muted: useSyncExternalStore(onMuteChange, isMuted),
	toggle,
});

/**
 * Turns all sounds off and on again, for good. During a match, the M key does
 * the same.
 */
export const MuteButton = ({ inMatch = false }: { inMatch?: boolean }) => {
	const { muted } = useMute();

	useEffect(() => {
		if (!inMatch) return;
		const onKeyDown = (event: KeyboardEvent) => {
			const { key, repeat, ctrlKey, metaKey, altKey } = event;
			// With one of those, it is a shortcut of the browser.
			if (repeat || ctrlKey || metaKey || altKey) return;
			if (key.toLowerCase() === "m") toggle();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [inMatch]);

	return (
		<button
			type="button"
			className="small-button"
			aria-label="Mute sounds"
			aria-pressed={muted}
			title={inMatch ? "Mute sounds (M)" : "Mute sounds"}
			// The click would otherwise also attack, and take the focus and Space.
			onMouseDown={(event) => event.preventDefault()}
			onClick={toggle}
		>
			<SoundIcon muted={muted} />
			Mute
		</button>
	);
};
