/** Small drawings on buttons, in the colour of their text. */

export const SoundIcon = ({ muted }: { muted: boolean }) => (
	<svg
		className="icon"
		aria-hidden
		viewBox="0 0 11 11"
		fill="currentColor"
		shapeRendering="crispEdges"
	>
		<path d="M0 4h2v3H0zM2 3h1v5H2zM3 2h1v7H3zM4 1h1v9H4z" />
		{!muted && <path d="M6 4h1v3H6zM8 2h1v7H8z" />}
	</svg>
);

export const RemoveIcon = () => (
	<svg
		className="icon"
		aria-hidden
		viewBox="0 0 22 22"
		stroke="currentColor"
		strokeWidth="3.5"
		fill="none"
	>
		<path d="M4 4l14 14M18 4L4 18" />
	</svg>
);

export const SwapIcon = () => (
	<svg
		className="icon"
		aria-hidden
		viewBox="0 0 22 22"
		stroke="currentColor"
		strokeWidth="2.5"
		fill="none"
	>
		<path d="M3 7h15M14 3l4 4-4 4M19 15H4M8 11l-4 4 4 4" />
	</svg>
);
