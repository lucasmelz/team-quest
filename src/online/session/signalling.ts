import { type Clock, type RoomTimeouts, createTimer } from "./clock";
import type { ServerStatus } from "./room";
import type { SignallingHandlers } from "./transport";

type SignallingOptions = {
	clock: Clock;
	timeouts: RoomTimeouts;
	/** Makes one attempt to reach the server. */
	open: (handlers: SignallingHandlers) => void;
	/** Told every new status. It is `connecting` at first. */
	changed: (status: ServerStatus) => void;
};

/** Reaches the server, and tries again whenever that fails or it is lost. */
export const createSignalling = ({
	clock,
	timeouts,
	open,
	changed,
}: SignallingOptions) => {
	let attempt: "none" | "trying" | "done" | "stopped" = "none";
	let status: ServerStatus = "connecting";
	const retry = createTimer(clock);
	const slow = createTimer(clock);

	const change = (next: ServerStatus) => {
		if (next === status) return;
		status = next;
		slow.stop();
		if (status === "connecting") waitForIt();
		changed(status);
	};
	/** The server may not even say that it can't be reached. */
	const waitForIt = () =>
		slow.start(timeouts.stillTryingAfter, () => change("unreachable"));

	const reach = () => {
		if (attempt !== "none") return;
		attempt = "trying";
		open({
			open: () => {
				if (attempt !== "trying") return;
				attempt = "done";
				change("reached");
			},
			lost: () => {
				if (attempt === "stopped") return;
				attempt = "none";
				retry.start(timeouts.signallingRetryEvery, reach);
				// One that was there is often back at once.
				change(status === "reached" ? "connecting" : "unreachable");
			},
		});
	};

	return {
		get status() {
			return status;
		},
		start: () => {
			waitForIt();
			reach();
		},
		/** Tries no more, and says nothing more. */
		stop: () => {
			attempt = "stopped";
			retry.stop();
			slow.stop();
		},
	};
};
