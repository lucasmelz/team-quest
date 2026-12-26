import { act } from "@testing-library/react";

/** What happy-dom adds to the window, as far as it is needed here. */
type Emulated = {
	happyDOM: {
		setViewport: (viewport: { width: number; height: number }) => void;
		settings: { navigator: { maxTouchPoints: number } };
	};
};

type Device = {
	width: number;
	height: number;
	/** Whether a finger is what points at things, and not a mouse. */
	touch: boolean;
	/** The height that an open keyboard takes from the page, if any. */
	keyboard?: number;
};

const { happyDOM } = window as unknown as Emulated;
// Kept here, in case a test puts something else in its place.
const deviceScreen = window.screen;
const usual: Device = {
	width: window.innerWidth,
	height: window.innerHeight,
	touch: false,
};

/**
 * Shows the page on another device for the rest of this test, or turns the one
 * that it is on.
 */
export const showOn = ({ width, height, touch, keyboard = 0 }: Device) =>
	act(() => {
		Object.assign(deviceScreen, { width, height });
		happyDOM.settings.navigator.maxTouchPoints = touch ? 5 : 0;
		happyDOM.setViewport({ width, height: height - keyboard });
		// The size may be the same, but not the way to point.
		window.dispatchEvent(new Event("resize"));
	});

/** Back to a computer. It happens after every test. */
export const resetScreen = () => showOn(usual);
