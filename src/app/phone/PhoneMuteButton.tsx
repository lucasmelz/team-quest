import { useSyncExternalStore } from "react";
import { isMuted, onMuteChange, setMuted } from "../../game/sound/mute";
import { PixelIcon } from "../icons";

type PhoneMuteButtonProps = {
	/** Where there is no room for the word. */
	iconOnly?: boolean;
	/** For a background instead of a panel. */
	dark?: boolean;
};

/** Turns all sounds off and on again. The icon shows which one it is now. */
export const PhoneMuteButton = ({ iconOnly, dark }: PhoneMuteButtonProps) => {
	const muted = useSyncExternalStore(onMuteChange, isMuted);
	return (
		<button
			type="button"
			className={dark ? "phone-button dark framed" : "phone-button framed"}
			aria-label="Mute sounds"
			aria-pressed={muted}
			onClick={() => setMuted(!muted)}
		>
			<PixelIcon name={muted ? "mute" : "sound"} />
			{!iconOnly && "Mute"}
		</button>
	);
};
