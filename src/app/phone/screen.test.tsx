import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { showOn } from "../../test/phone";
import { currentScreen, watchScreen } from "./screen";
import { useScreen } from "./useScreen";

const NOT_A_PHONE = { phone: false, upright: false, small: false, large: false };
const PHONE = { ...NOT_A_PHONE, phone: true };

const on = (width: number, height: number, touch = true) => {
	showOn({ width, height, touch });
	return currentScreen();
};

describe("the screen", () => {
	it("knows a phone by touch and its shorter side", () => {
		expect(currentScreen()).toEqual(NOT_A_PHONE);
		expect(on(844, 390)).toEqual(PHONE);
		expect(on(900, 499)).toEqual({ ...PHONE, large: true });
		expect(on(900, 500)).toEqual(NOT_A_PHONE);
		// A tablet, either way up.
		expect(on(1180, 820)).toEqual(NOT_A_PHONE);
		expect(on(820, 1180)).toEqual(NOT_A_PHONE);
	});

	it("isn't fooled by a keyboard, which makes the page lower", () => {
		const withKeyboard = (width: number, height: number, keyboard: number) => {
			showOn({ width, height, touch: true, keyboard });
			return currentScreen();
		};
		// A tablet stays one, or the field would go away while someone types.
		expect(withKeyboard(1180, 820, 400)).toEqual(NOT_A_PHONE);
		expect(withKeyboard(820, 1180, 700)).toEqual(NOT_A_PHONE);
		expect(withKeyboard(844, 390, 200)).toMatchObject({ phone: true });
		expect(withKeyboard(390, 844, 300)).toMatchObject({
			phone: true,
			upright: true,
		});
	});

	it("still knows a phone in a browser that hides the device's size", () => {
		vi.stubGlobal("screen", {});
		expect(on(844, 390)).toEqual(PHONE);
		expect(on(390, 844)).toMatchObject({ phone: true, upright: true });
		expect(on(1180, 820)).toEqual(NOT_A_PHONE);
		vi.unstubAllGlobals();
	});

	it("never takes a small window on a computer for one", () => {
		expect(on(844, 390, false)).toEqual(NOT_A_PHONE);
		expect(on(390, 844, false)).toEqual(NOT_A_PHONE);
	});

	it("knows when a phone is upright", () => {
		expect(on(390, 844)).toMatchObject({ phone: true, upright: true });
		expect(on(499, 1000)).toMatchObject({ phone: true, upright: true });
		expect(on(844, 390)).toMatchObject({ phone: true, upright: false });
	});

	it("knows how much room there is", () => {
		expect(on(667, 331)).toEqual({ ...PHONE, small: true });
		expect(on(932, 430)).toEqual({ ...PHONE, large: true });
		expect(on(740, 360)).toEqual(PHONE);
		expect(on(739, 360)).toEqual({ ...PHONE, small: true });
		expect(on(740, 359)).toEqual({ ...PHONE, small: true });
		expect(on(844, 419)).toEqual(PHONE);
		expect(on(844, 420)).toEqual({ ...PHONE, large: true });
	});

	it("tells once about every change, until nobody listens", () => {
		on(844, 390);
		const listener = vi.fn();
		const stop = watchScreen(listener);
		on(850, 395);
		expect(listener).not.toHaveBeenCalled();
		on(390, 844);
		expect(listener).toHaveBeenCalledTimes(1);
		on(844, 390);
		expect(listener).toHaveBeenCalledTimes(2);
		stop();
		on(390, 844);
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it("is the same object until something changes", () => {
		const before = on(844, 390);
		expect(on(850, 395)).toBe(before);
		expect(on(390, 844)).not.toBe(before);
	});

	it("is followed by components", () => {
		const Shown = () => <p>{useScreen().upright ? "upright" : "sideways"}</p>;
		on(844, 390);
		render(<Shown />);
		expect(screen.getByText("sideways")).toBeInTheDocument();
		on(390, 844);
		expect(screen.getByText("upright")).toBeInTheDocument();
	});
});
