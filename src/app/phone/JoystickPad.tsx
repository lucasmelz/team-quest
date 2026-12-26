import type { Joystick } from "../../game/input/Joystick";
import { PixelIcon } from "../icons";
import { pixelCircle, pixelRing } from "./pixelCircle";
import { useTouches } from "./useTouches";
import { useWatched } from "./useWatched";

const SIZES = { stick: 120, knob: 56 };
/** How far the knob goes from the middle, in px. */
const REACH = 34;

/**
 * Where the left thumb walks. The joystick is only faint until then, and jumps
 * to wherever the thumb comes down.
 */
export const JoystickPad = ({ joystick }: { joystick: Joystick }) => {
	const { centre, moveX, moveY } = useWatched(joystick.view, (view) => view);
	const reach = REACH / (Math.hypot(moveX, moveY) || 1);
	return (
		<>
			<div ref={useTouches(joystick)} className="joystick-zone" />
			<div
				className={centre ? "joystick held" : "joystick"}
				style={{
					width: SIZES.stick,
					height: SIZES.stick,
					...(centre && {
						left: centre.x - SIZES.stick / 2,
						top: centre.y - SIZES.stick / 2,
					}),
				}}
				aria-hidden
			>
				<span
					className="joystick-ground"
					style={{ clipPath: pixelCircle(SIZES.stick) }}
				/>
				<span
					className="joystick-edge"
					style={{ clipPath: pixelRing(SIZES.stick) }}
				/>
				{Array.from({ length: 8 }, (_, eighth) => (
					<span
						key={eighth}
						className="joystick-dot"
						style={{ transform: `rotate(${eighth * 45}deg)` }}
					/>
				))}
				<span
					className="joystick-knob"
					style={{
						width: SIZES.knob,
						height: SIZES.knob,
						clipPath: pixelCircle(SIZES.knob),
						transform: `translate(${Math.round(moveX * reach)}px, ${Math.round(moveY * reach)}px)`,
					}}
				>
					<span style={{ clipPath: pixelCircle(SIZES.knob - 8) }}>
						<PixelIcon name="walk" />
					</span>
				</span>
			</div>
		</>
	);
};
