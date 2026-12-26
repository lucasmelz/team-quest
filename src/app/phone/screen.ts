/** What the page has to know about the screen that it is on. */
export type Screen = {
	/** A touch device whose shorter side is under 500 px. */
	phone: boolean;
	/** Held upright, which asks the player to turn it. */
	upright: boolean;
	/** Little room: under 740 px wide or 360 px high. */
	small: boolean;
	/** Room for larger Heroes: at least 420 px high. */
	large: boolean;
};

/** Everything else, such as a computer or a tablet. */
const NOT_A_PHONE: Screen = {
	phone: false,
	upright: false,
	small: false,
	large: false,
};

/*
 * Media queries, and not `innerWidth`: they agree with the CSS, and zooming in
 * doesn't change them. "Under 500 px" is 499.98, as a size can be a fraction.
 */
const QUERIES = {
	coarse: "(pointer: coarse)",
	narrow: "(max-width: 499.98px)",
	low: "(max-height: 499.98px)",
	upright: "(orientation: portrait)",
	smallWidth: "(max-width: 739.98px)",
	smallHeight: "(max-height: 359.98px)",
	large: "(min-height: 420px)",
};

const matches = (query: keyof typeof QUERIES) =>
	window.matchMedia(QUERIES[query]).matches;

/**
 * A tablet, also while its keyboard leaves less than 500 px of the page. A
 * browser that doesn't tell the size counts as a phone.
 */
const isLargeDevice = () => {
	const { width, height } = window.screen;
	return Math.min(width, height) >= 500;
};

const measure = (): Screen => {
	const phone =
		matches("coarse") &&
		(matches("narrow") || matches("low")) &&
		!isLargeDevice();
	if (!phone) return NOT_A_PHONE;
	return {
		phone,
		upright: matches("upright"),
		small: matches("smallWidth") || matches("smallHeight"),
		large: matches("large"),
	};
};

const isSame = (a: Screen, b: Screen) =>
	a.phone === b.phone &&
	a.upright === b.upright &&
	a.small === b.small &&
	a.large === b.large;

let last = NOT_A_PHONE;

/**
 * The screen as it is now. Only a phone is ever `upright`, `small` or `large`.
 * It is the same object for as long as nothing changes.
 */
export const currentScreen = (): Screen => {
	const now = measure();
	if (!isSame(now, last)) last = now;
	return last;
};

/**
 * Calls the listener after every change, such as when the phone is turned, and
 * never without one. Returns what stops it.
 */
export const watchScreen = (listener: () => void): (() => void) => {
	let seen = currentScreen();
	const check = () => {
		const now = currentScreen();
		if (isSame(now, seen)) return;
		seen = now;
		listener();
	};
	// Browsers don't agree on which of these comes first after a turn, or on
	// whether the sizes are already new by then.
	const lists = Object.values(QUERIES).map((query) => window.matchMedia(query));
	for (const list of lists) list.addEventListener("change", check);
	window.addEventListener("resize", check);
	window.addEventListener("orientationchange", check);
	return () => {
		for (const list of lists) list.removeEventListener("change", check);
		window.removeEventListener("resize", check);
		window.removeEventListener("orientationchange", check);
	};
};
