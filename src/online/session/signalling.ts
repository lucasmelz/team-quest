import { type Clock, type RoomTimeouts, createTimer } from "./clock";
import type { SignallingHandlers } from "./transport";

type SignallingOptions = {
	clock: Clock;
	timeouts: RoomTimeouts;
	/** Makes one attempt to reach the server. */
	open: (handlers: SignallingHandlers) => void;
	/** The server is reached, for the first time or again. */
	reached: () => void;
};

/** Reaches the server, and tries again whenever that fails or it is lost. */
export const createSignalling = ({
	clock,
	timeouts,
	open,
	reached,
}: SignallingOptions) => {
	let state: "down" | "trying" | "up" | "stopped" = "down";
	const retry = createTimer(clock);

	const reach = () => {
		if (state !== "down") return;
		state = "trying";
		open({
			open: () => {
				if (state !== "trying") return;
				state = "up";
				reached();
			},
			lost: () => {
				if (state === "stopped") return;
				state = "down";
				retry.start(timeouts.signallingRetryEvery, reach);
			},
		});
	};

	return {
		get up() {
			return state === "up";
		},
		reach,
		/** Tries no more, and says nothing more. */
		stop: () => {
			state = "stopped";
			retry.stop();
		},
	};
};
