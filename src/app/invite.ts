import { useState } from "react";
import type { ServerStatus } from "../online/session/room";

/** Copies the link to the Room, and knows whether it has. */
export const useCopy = (link: string) => {
	const [result, setResult] = useState<"copied" | "failed" | null>(null);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(link);
			setResult("copied");
		} catch (error) {
			// The link can still be copied by hand.
			console.error(error);
			setResult("failed");
		}
	};
	return {
		copied: result === "copied",
		failed: result === "failed",
		copy: () => void copy(),
	};
};

type Who = { isAlone: boolean; isHost: boolean };

/** What it means that the server doesn't answer. */
export const aboutNoServer = ({ isAlone, isHost }: Who) =>
	[
		"The server that connects players isn't answering, so nobody new can join for now.",
		isHost &&
			`You can still ${isAlone ? "play with bots" : "start with everyone who is here"}.`,
	]
		.filter(Boolean)
		.join(" ");

/** What stands instead of the link, while nobody could come in with it. */
export const aboutNoLink = ({
	server,
	...who
}: Who & { server: Exclude<ServerStatus, "reached"> }) =>
	server === "connecting"
		? "Getting the link for your friends…"
		: `${aboutNoServer(who)} The link will be here once the server answers.`;
