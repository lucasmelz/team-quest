import { describe, expect, it } from "vitest";
import { readGuestMessage } from "./protocol";

describe("a Guest's purchase", () => {
	it.each(["weapon", "armour", "boots"])("can be for the %s", (slot) => {
		expect(readGuestMessage({ type: "buy", slot })).toEqual({
			type: "buy",
			slot,
		});
	});

	it.each(["cape", "toString", 1, null, undefined])(
		"is ignored for a slot that doesn't exist: %s",
		(slot) => {
			expect(readGuestMessage({ type: "buy", slot })).toBeNull();
		},
	);
});
