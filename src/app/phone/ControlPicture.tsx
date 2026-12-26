import type { ReactNode } from "react";
import { PixelIcon } from "../icons";

/**
 * A disc of square cells, as the path of an SVG. A cell belongs to it if its
 * middle does.
 */
const disc = (cells: number, x = 0, y = 0) => {
	const radius = cells / 2;
	return Array.from({ length: cells }, (_, row) => {
		const half = Math.sqrt(radius ** 2 - (row + 0.5 - radius) ** 2);
		const start = Math.ceil(radius - half - 0.5);
		const width = cells - 2 * start;
		return `M${x + start} ${y + row}h${width}v1h${-width}z`;
	}).join("");
};

const BUTTON = { ring: disc(15), inside: disc(13, 1, 1) };
/** The knob is at the top right, as if a thumb had dragged it there. */
const JOYSTICK = {
	ring: disc(30),
	inside: disc(28, 1, 1),
	knobEdge: disc(14, 14, 2),
	knob: disc(12, 15, 3),
};
const EIGHT_WAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** What a round button of a match looks like, with its icon in it. */
export const ButtonPicture = ({ children }: { children: ReactNode }) => (
	<span className="control-picture" aria-hidden>
		<svg viewBox="0 0 15 15" shapeRendering="crispEdges">
			<path className="ring" d={BUTTON.ring} />
			<path className="inside" d={BUTTON.inside} />
		</svg>
		<span>{children}</span>
	</span>
);

/** What the joystick of a match looks like, at half its size. */
export const JoystickPicture = () => (
	<span className="control-picture joystick-picture" aria-hidden>
		<svg viewBox="0 0 30 30" shapeRendering="crispEdges">
			<path className="ring" d={JOYSTICK.ring} />
			<path className="inside" d={JOYSTICK.inside} />
			{EIGHT_WAYS.map((angle) => (
				<path
					key={angle}
					className="ring"
					d="M14 2h2v2h-2z"
					transform={`rotate(${angle} 15 15)`}
					opacity={angle % 90 ? 0.55 : 1}
				/>
			))}
			<path className="knob-edge" d={JOYSTICK.knobEdge} />
			<path className="ring" d={JOYSTICK.knob} />
		</svg>
		<PixelIcon name="walk" />
	</span>
);
