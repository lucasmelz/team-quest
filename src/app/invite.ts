import { useState } from "react";
import type { ServerStatus } from "../online/session/room";

/** Copies the link to the Room, and knows when it has. */
export const useCopy = (link: string) => {
	const [copied, setCopied] = useState(false);
	const copy = () => {
		navigator.clipboard.writeText(link).then(
			() => setCopied(true),
			// The link can still be copied by hand.
			(error: unknown) => console.error(error),
		);
	};
	return { copied, copy };
};

type NoLink = {
	server: Exclude<ServerStatus, "reached">;
	isAlone: boolean;
	isHost: boolean;
};

/** What stands instead of the link, while nobody could come in with it. */
export const aboutNoLink = ({ server, isAlone, isHost }: NoLink) =>
	server === "connecting"
		? "Getting the link for your friends…"
		: [
				"The server that connects players isn't answering, so nobody new can join for now.",
				isHost &&
					`You can still ${isAlone ? "play with bots" : "start with everyone who is here"}.`,
				"The link will be here once the server answers.",
			]
				.filter(Boolean)
				.join(" ");
