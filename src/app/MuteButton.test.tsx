import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Loads the page anew, as after a refresh. */
const open = async (inMatch = false) => {
	cleanup();
	vi.resetModules();
	const { MuteButton } = await import("./MuteButton");
	const { isMuted } = await import("../game/sound/mute");
	render(<MuteButton inMatch={inMatch} />);
	return { isMuted };
};
const button = () => screen.getByRole("button", { name: "Mute sounds" });
const pressed = () => button().getAttribute("aria-pressed");

beforeEach(() => localStorage.clear());
afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("the mute button", () => {
	it("turns the sounds off and on, and the browser remembers it", async () => {
		const { isMuted } = await open();
		expect(pressed()).toBe("false");
		expect(isMuted()).toBe(false);

		fireEvent.click(button());
		expect(pressed()).toBe("true");
		expect(isMuted()).toBe(true);

		const again = await open(true);
		expect(pressed()).toBe("true");
		expect(again.isMuted()).toBe(true);
		fireEvent.click(button());
		await open();
		expect(pressed()).toBe("false");
	});

	it("works without storage, until the page closes", async () => {
		const blocked = () => {
			throw new DOMException("denied", "SecurityError");
		};
		vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
		const { isMuted } = await open();
		expect(pressed()).toBe("false");

		fireEvent.click(button());
		expect(pressed()).toBe("true");
		expect(isMuted()).toBe(true);
	});

	it("leaves the mouse and the focus to the game", async () => {
		await open(true);
		// Phaser takes any other click on the page for one on the game.
		expect(fireEvent.mouseDown(button())).toBe(false);
	});

	it("has a key during a match only", async () => {
		await open(true);
		fireEvent.keyDown(window, { key: "m" });
		expect(pressed()).toBe("true");
		// Held down, or a shortcut of the browser.
		fireEvent.keyDown(window, { key: "m", repeat: true });
		fireEvent.keyDown(window, { key: "m", metaKey: true });
		expect(pressed()).toBe("true");
		// With caps lock.
		fireEvent.keyDown(window, { key: "M" });
		expect(pressed()).toBe("false");

		await open();
		fireEvent.keyDown(window, { key: "m" });
		expect(pressed()).toBe("false");
	});
});
