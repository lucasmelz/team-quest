import { describe, expect, it } from "vitest";
import { AROUND_HERO, boxAroundMouse } from "./brackets";

describe("The brackets around the mouse", () => {
	const box = boxAroundMouse({ x: 100, y: 200 });

	it("are half as large as those around a Hero", () => {
		expect(box.right - box.left).toBe((AROUND_HERO.right - AROUND_HERO.left) / 2);
		expect(box.bottom - box.top).toBe((AROUND_HERO.bottom - AROUND_HERO.top) / 2);
	});

	it("have the mouse right in the middle", () => {
		expect((box.left + box.right) / 2).toBe(100);
		expect((box.top + box.bottom) / 2).toBe(200);
	});
});
