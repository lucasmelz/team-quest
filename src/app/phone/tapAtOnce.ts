import type { TouchEvent } from "react";

/**
 * For `onTouchEnd`, around buttons of a match. A browser makes no click from a
 * tap while another finger is down, such as the thumb on the joystick. This one
 * comes as soon as the finger lifts, whatever the others do.
 */
export const tapAtOnce = (event: TouchEvent) => {
	const { target } = event;
	const touch = event.changedTouches[0];
	// The browser has scrolled with this touch, or done something else with it.
	if (!event.cancelable || !touch || !(target instanceof Element)) return;
	const tapped = target.closest("button, a") ?? target;
	// No second click from the browser, which could hit what is there by then.
	event.preventDefault();
	const { left, right, top, bottom } = tapped.getBoundingClientRect();
	const { clientX: x, clientY: y } = touch;
	const isInside = x >= left && x <= right && y >= top && y <= bottom;
	if (isInside && tapped instanceof HTMLElement) tapped.click();
};
