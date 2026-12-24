import { afterEach, expect, it, vi } from "vitest";
import {
	hostNewRoom,
	keepRemoved,
	readHostedRoom,
	readSavedRoom,
	saveRoom,
} from "./hostedRoom";

afterEach(() => {
	vi.useRealTimers();
	sessionStorage.clear();
});

it("keeps a Room for this tab, and knows how old the save is", () => {
	vi.useFakeTimers();
	const id = hostNewRoom();
	expect(readSavedRoom(id)).toBeNull();

	saveRoom(id, "ended");
	vi.advanceTimersByTime(12_000);
	expect(readSavedRoom(id)).toEqual({ room: "ended", age: 12_000 });
	expect(readSavedRoom("teamquest-other")).toBeNull();

	// The two don't get in each other's way.
	keepRemoved(id, "someone");
	expect(readHostedRoom(id)?.removed).toEqual(["someone"]);
	expect(readSavedRoom(id)?.room).toBe("ended");

	expect(readSavedRoom(hostNewRoom())).toBeNull();
});
