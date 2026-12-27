import { describe, expect, it } from "vitest";
import { boxAroundMouse } from "./brackets";

describe("The brackets around the mouse", () => {
	const box = boxAroundMouse({ x: 100, y: 200 });

	it("are much smaller than those around a Hero, in whole pixels", () => {
		expect(box.right - box.left).toBe(26);
		expect(box.bottom - box.top).toBe(26);
	});

	it("have the mouse right in the middle", () => {
		expect((box.left + box.right) / 2).toBe(100);
		expect((box.top + box.bottom) / 2).toBe(200);
	});
});
