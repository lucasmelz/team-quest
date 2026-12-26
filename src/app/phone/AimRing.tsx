import { type ReactNode, useCallback } from "react";
import type { Watched } from "../../game/Watched";
import type { Drag } from "../../game/input/DragButton";
import { RoundIcon } from "./RoundButton";
import { pixelCircle, pixelRing } from "./pixelCircle";
import { useWatched } from "./useWatched";

const SIZES = { ring: 132, thumb: 60, middle: 44 };
/** How far the thumb's icon goes from the middle, in px. */
const REACH = 46;

type AimRingProps = {
	drag: Watched<Drag | null>;
	/** What the thumb carries, 48 px. */
	icon: string;
	/** Says what happens back in the middle, where it lights up. */
	middle: ReactNode;
	/** Whether nothing happens if the thumb lifts there. It then says so. */
	cancels?: boolean;
};

/** Opens around a button while the player aims by hand. */
export const AimRing = ({
	drag,
	icon,
	middle,
	cancels = false,
}: AimRingProps) => {
	const stage = useWatched(drag, (value) => value?.stage ?? "pressed");
	// The thumb moves too often to render for it.
	const followThumb = useCallback(
		(thumb: HTMLElement | null) => {
			if (!thumb) return;
			const place = () => {
				const { x, y } = drag.get() ?? { x: 0, y: 0 };
				const part = Math.min(1, REACH / (Math.hypot(x, y) || 1));
				thumb.style.transform = `translate(${Math.round(x * part)}px, ${Math.round(y * part)}px)`;
			};
			place();
			return drag.watch(place);
		},
		[drag],
	);
	if (stage === "pressed") return null;
	return (
		<span
			className={`aim-ring ${stage}`}
			style={{ width: SIZES.ring, height: SIZES.ring }}
			aria-hidden
		>
			<span
				className="aim-ground"
				style={{ clipPath: pixelCircle(SIZES.ring) }}
			/>
			<span className="aim-edge" style={{ clipPath: pixelRing(SIZES.ring) }} />
			<span
				className="aim-middle"
				style={{
					width: SIZES.middle,
					height: SIZES.middle,
					clipPath: pixelCircle(SIZES.middle),
				}}
			>
				{middle}
			</span>
			{stage === "out" && (
				<span
					ref={followThumb}
					className="aim-thumb"
					style={{ width: SIZES.thumb, height: SIZES.thumb }}
				>
					<span
						className="aim-carried"
						style={{ clipPath: pixelCircle(SIZES.thumb - 8) }}
					>
						<RoundIcon src={icon} size={48} />
					</span>
					<span
						className="aim-carried-edge"
						style={{ clipPath: pixelRing(SIZES.thumb) }}
					/>
				</span>
			)}
			{cancels && (
				<span className="aim-hint">
					{stage === "back" ? "Let go to cancel" : "Back to × to cancel"}
				</span>
			)}
		</span>
	);
};
