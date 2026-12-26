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

/** The icons for phones, each 11×11 px of art. */
const PIXEL_ICONS = {
	check: "M9 1h2v1h-2zM8 2h3v1h-3zM7 3h3v1h-3zM0 4h2v1h-2zM6 4h3v1h-3zM0 5h3v1h-3zM5 5h3v1h-3zM1 6h6v1h-6zM2 7h4v1h-4zM3 8h2v1h-2z",
	copy: "M3 0h7v1h-7zM3 1h1v1h-1zM9 1h1v1h-1zM3 2h1v1h-1zM9 2h1v1h-1zM1 3h5v1h-5zM9 3h1v1h-1zM1 4h1v1h-1zM5 4h1v1h-1zM9 4h1v1h-1zM1 5h1v1h-1zM5 5h1v1h-1zM9 5h1v1h-1zM1 6h1v1h-1zM5 6h5v1h-5zM1 7h1v1h-1zM5 7h1v1h-1zM1 8h1v1h-1zM5 8h1v1h-1zM1 9h5v1h-5z",
	hand: "M4 0h2v1h-2zM4 1h2v1h-2zM4 2h2v1h-2zM4 3h4v1h-4zM4 4h6v1h-6zM1 5h2v1h-2zM4 5h6v1h-6zM1 6h9v1h-9zM2 7h8v1h-8zM2 8h8v1h-8zM3 9h6v1h-6zM3 10h6v1h-6z",
	leave: "M0 0h6v1h-6zM0 1h1v1h-1zM5 1h1v1h-1zM0 2h1v1h-1zM5 2h1v1h-1zM8 2h1v1h-1zM0 3h1v1h-1zM8 3h2v1h-2zM0 4h1v1h-1zM4 4h7v1h-7zM0 5h1v1h-1zM4 5h7v1h-7zM0 6h1v1h-1zM8 6h2v1h-2zM0 7h1v1h-1zM5 7h1v1h-1zM8 7h1v1h-1zM0 8h1v1h-1zM5 8h1v1h-1zM0 9h6v1h-6z",
	lock: "M3 0h5v1h-5zM2 1h2v1h-2zM7 1h2v1h-2zM2 2h1v1h-1zM8 2h1v1h-1zM2 3h1v1h-1zM8 3h1v1h-1zM1 4h9v1h-9zM1 5h9v1h-9zM1 6h4v1h-4zM6 6h4v1h-4zM1 7h4v1h-4zM6 7h4v1h-4zM1 8h9v1h-9zM1 9h9v1h-9z",
	menu: "M0 1h11v1h-11zM0 2h11v1h-11zM0 5h11v1h-11zM0 6h11v1h-11zM0 9h11v1h-11zM0 10h11v1h-11z",
	mute: "M4 0h1v1h-1zM3 1h2v1h-2zM2 2h3v1h-3zM0 3h5v1h-5zM6 3h1v1h-1zM10 3h1v1h-1zM0 4h5v1h-5zM7 4h1v1h-1zM9 4h1v1h-1zM0 5h5v1h-5zM8 5h1v1h-1zM2 6h3v1h-3zM7 6h1v1h-1zM9 6h1v1h-1zM3 7h2v1h-2zM6 7h1v1h-1zM10 7h1v1h-1zM4 8h1v1h-1z",
	pause: "M1 1h3v1h-3zM7 1h3v1h-3zM1 2h3v1h-3zM7 2h3v1h-3zM1 3h3v1h-3zM7 3h3v1h-3zM1 4h3v1h-3zM7 4h3v1h-3zM1 5h3v1h-3zM7 5h3v1h-3zM1 6h3v1h-3zM7 6h3v1h-3zM1 7h3v1h-3zM7 7h3v1h-3zM1 8h3v1h-3zM7 8h3v1h-3zM1 9h3v1h-3zM7 9h3v1h-3z",
	pencil: "M8 0h2v1h-2zM7 1h4v1h-4zM6 2h1v1h-1zM8 2h3v1h-3zM5 3h1v1h-1zM9 3h1v1h-1zM4 4h1v1h-1zM8 4h1v1h-1zM3 5h1v1h-1zM7 5h1v1h-1zM2 6h1v1h-1zM6 6h1v1h-1zM1 7h2v1h-2zM5 7h1v1h-1zM1 8h3v1h-3zM1 9h2v1h-2z",
	play: "M2 0h2v1h-2zM2 1h4v1h-4zM2 2h6v1h-6zM2 3h8v1h-8zM2 4h9v1h-9zM2 5h9v1h-9zM2 6h8v1h-8zM2 7h6v1h-6zM2 8h4v1h-4zM2 9h2v1h-2z",
	share: "M5 0h1v1h-1zM4 1h3v1h-3zM3 2h5v1h-5zM5 3h1v1h-1zM5 4h1v1h-1zM1 5h2v1h-2zM5 5h1v1h-1zM8 5h2v1h-2zM1 6h1v1h-1zM5 6h1v1h-1zM9 6h1v1h-1zM1 7h1v1h-1zM9 7h1v1h-1zM1 8h1v1h-1zM9 8h1v1h-1zM1 9h9v1h-9z",
	skull: "M2 0h7v1h-7zM1 1h9v1h-9zM1 2h9v1h-9zM1 3h2v1h-2zM5 3h1v1h-1zM8 3h2v1h-2zM1 4h2v1h-2zM5 4h1v1h-1zM8 4h2v1h-2zM1 5h4v1h-4zM6 5h4v1h-4zM2 6h7v1h-7zM3 7h1v1h-1zM5 7h1v1h-1zM7 7h1v1h-1zM3 8h1v1h-1zM5 8h1v1h-1zM7 8h1v1h-1z",
	sound: "M4 0h1v1h-1zM3 1h2v1h-2zM2 2h3v1h-3zM6 2h1v1h-1zM9 2h1v1h-1zM0 3h5v1h-5zM7 3h1v1h-1zM10 3h1v1h-1zM0 4h5v1h-5zM7 4h1v1h-1zM10 4h1v1h-1zM0 5h5v1h-5zM7 5h1v1h-1zM10 5h1v1h-1zM2 6h3v1h-3zM6 6h1v1h-1zM9 6h1v1h-1zM3 7h2v1h-2zM4 8h1v1h-1z",
	stun: "M5 0h1v1h-1zM5 1h1v1h-1zM4 2h3v1h-3zM1 3h9v1h-9zM2 4h7v1h-7zM3 5h5v1h-5zM2 6h7v1h-7zM2 7h3v1h-3zM6 7h3v1h-3zM1 8h2v1h-2zM8 8h2v1h-2z",
	swap: "M7 1h1v1h-1zM1 2h9v1h-9zM1 3h9v1h-9zM7 4h1v1h-1zM3 6h1v1h-1zM1 7h9v1h-9zM1 8h9v1h-9zM3 9h1v1h-1z",
	sword: "M9 0h2v1h-2zM8 1h3v1h-3zM7 2h3v1h-3zM6 3h3v1h-3zM5 4h3v1h-3zM0 5h1v1h-1zM4 5h3v1h-3zM0 6h2v1h-2zM3 6h3v1h-3zM1 7h4v1h-4zM2 8h3v1h-3zM1 9h2v1h-2zM4 9h2v1h-2zM0 10h2v1h-2zM5 10h2v1h-2z",
	tune: "M1 0h2v1h-2zM0 1h8v1h-8zM1 2h2v1h-2zM7 4h2v1h-2zM1 5h10v1h-10zM7 6h2v1h-2zM3 8h2v1h-2zM0 9h10v1h-10zM3 10h2v1h-2z",
	up: "M5 0h1v1h-1zM4 1h3v1h-3zM3 2h5v1h-5zM2 3h7v1h-7zM1 4h9v1h-9zM4 5h3v1h-3zM4 6h3v1h-3zM4 7h3v1h-3zM4 8h3v1h-3zM4 9h3v1h-3z",
	walk: "M5 0h1v1h-1zM4 1h3v1h-3zM3 2h5v1h-5zM2 3h1v1h-1zM5 3h1v1h-1zM8 3h1v1h-1zM1 4h2v1h-2zM5 4h1v1h-1zM8 4h2v1h-2zM0 5h11v1h-11zM1 6h2v1h-2zM5 6h1v1h-1zM8 6h2v1h-2zM2 7h1v1h-1zM5 7h1v1h-1zM8 7h1v1h-1zM3 8h5v1h-5zM4 9h3v1h-3zM5 10h1v1h-1z",
	warn: "M5 0h1v1h-1zM4 1h3v1h-3zM4 2h1v1h-1zM6 2h1v1h-1zM3 3h2v1h-2zM6 3h2v1h-2zM3 4h2v1h-2zM6 4h2v1h-2zM2 5h3v1h-3zM6 5h3v1h-3zM2 6h7v1h-7zM1 7h4v1h-4zM6 7h4v1h-4zM1 8h9v1h-9zM0 9h11v1h-11z",
	x: "M1 1h2v1h-2zM8 1h2v1h-2zM1 2h3v1h-3zM7 2h3v1h-3zM2 3h3v1h-3zM6 3h3v1h-3zM3 4h5v1h-5zM4 5h3v1h-3zM3 6h5v1h-5zM2 7h3v1h-3zM6 7h3v1h-3zM1 8h3v1h-3zM7 8h3v1h-3zM1 9h2v1h-2zM8 9h2v1h-2z",
} as const;

export type PixelIconName = keyof typeof PIXEL_ICONS;

/** An icon for phones. Its size should be a whole number of times 11 px. */
export const PixelIcon = ({ name }: { name: PixelIconName }) => (
	<svg
		className="icon"
		aria-hidden
		viewBox="0 0 11 11"
		fill="currentColor"
		shapeRendering="crispEdges"
	>
		<path d={PIXEL_ICONS[name]} />
	</svg>
);

/** The gold coin, which has its own colours. */
export const CoinIcon = () => (
	<svg
		className="icon"
		aria-hidden
		viewBox="0 0 11 11"
		shapeRendering="crispEdges"
	>
		<path
			fill="#120b06"
			d="M3 0h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2v-2h-1v-5h1v-2h2z"
		/>
		<path
			fill="#f3b33d"
			d="M3 1h5v1h1v1h1v5h-1v1h-1v1h-5v-1h-1v-1h-1v-5h1v-1h1z"
		/>
		<path
			fill="#ffe09a"
			d="M3 1h5v1h-5zM2 2h1v1h-1zM1 3h1v4h-1z"
		/>
		<path
			fill="#c47d20"
			d="M5 3h1v5h-1zM9 4h1v4h-1v1h-1v1h-4v-1h4v-1h1z"
		/>
	</svg>
);
