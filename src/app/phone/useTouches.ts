import { useCallback } from "react";
import type { TouchTarget } from "../../game/input/touches";

/**
 * Gives the touches on an element to `target`: put the result in its `ref`. A
 * touch that began there is followed wherever it goes, and let go of when the
 * element is removed.
 */
export const useTouches = (target: TouchTarget) =>
	useCallback(
		(element: HTMLElement | null) => {
			if (!element) return;
			const placeOf = ({ clientX, clientY }: PointerEvent) => ({
				x: clientX,
				y: clientY,
			});
			const listeners = new AbortController();
			const { signal } = listeners;
			const on = (type: string, listener: (event: PointerEvent) => void) =>
				element.addEventListener(type, listener as EventListener, { signal });
			on("pointerdown", (event) => {
				if (event.button !== 0) return;
				target.down(event.pointerId, placeOf(event));
				// Browsers do this for a finger, but not for a mouse.
				element.setPointerCapture(event.pointerId);
			});
			on("pointermove", (event) => target.move(event.pointerId, placeOf(event)));
			on("pointerup", ({ pointerId }) => target.up(pointerId));
			on("pointercancel", ({ pointerId }) => target.cancel(pointerId));
			// It also comes after the two above, and then changes nothing.
			on("lostpointercapture", ({ pointerId }) => target.cancel(pointerId));
			// Keeps Safari from selecting text or zooming. React can't do it, as its
			// own listener is passive.
			element.addEventListener("touchstart", (event) => event.preventDefault(), {
				signal,
				passive: false,
			});
			return () => {
				listeners.abort();
				target.letGo();
			};
		},
		[target],
	);
