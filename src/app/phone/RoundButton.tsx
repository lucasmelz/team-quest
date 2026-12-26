import type { ReactNode } from "react";
import type { TouchTarget } from "../../game/input/touches";
import { pixelCircle, pixelRing } from "./pixelCircle";
import { useTouches } from "./useTouches";

/** `away` while the thumb carries the icon, so that only a ring is there. */
export type RoundButtonState = "ready" | "pressed" | "away";

type RoundButtonProps = {
	label: string;
	/** In px, with the ring around it. A multiple of 8. */
	size: number;
	state: RoundButtonState;
	/** Where it is on the screen. */
	className: string;
	/** What is told about its touches. */
	target: TouchTarget;
	/** What is on it, inside the ring. */
	children?: ReactNode;
	/** What is around it, such as an `AimRing`. It never gets a touch. */
	around?: ReactNode;
};

/** A button for a thumb. It works by touch alone, from when it is touched. */
export const RoundButton = ({
	label,
	size,
	state,
	className,
	target,
	children,
	around,
}: RoundButtonProps) => (
	<button
		ref={useTouches(target)}
		type="button"
		aria-label={label}
		className={`round-button ${state} ${className}`}
		style={{ width: size, height: size }}
	>
		<span className="round-shadow" style={{ clipPath: pixelCircle(size) }} />
		<span className="round-face">
			<span
				className="round-inside"
				style={{ clipPath: pixelCircle(size - 8) }}
			>
				{children}
			</span>
			<span className="round-ring" style={{ clipPath: pixelRing(size) }} />
		</span>
		{around}
	</button>
);

/** Pixel art in the middle of a round button. `size` is in px. */
export const RoundIcon = ({ src, size }: { src: string; size: number }) => (
	<img className="round-icon" src={src} alt="" width={size} height={size} />
);
