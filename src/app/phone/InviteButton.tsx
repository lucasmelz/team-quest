import { type ReactNode, useState } from "react";
import type { ServerStatus } from "../../online/session/room";
import { PixelIcon } from "../icons";
import { aboutNoLink, useCopy } from "../invite";
import { Panel } from "./Panel";
import { useShare } from "./share";

const Link = ({ link }: { link: string }) => {
	const share = useShare(link);
	const { copied, failed, copy } = useCopy(link);
	return (
		<>
			<p>
				Send the link to up to five friends. They play in the browser, with
				nothing to install.
			</p>
			{(!share || failed) && (
				<input
					aria-label="Link to this Room"
					readOnly
					value={link}
					onFocus={(event) => event.currentTarget.select()}
				/>
			)}
			{failed && (
				<p role="alert">Your browser can't copy it. Copy the link by hand.</p>
			)}
			<div className="phone-link">
				{share && (
					<button
						type="button"
						className="phone-button gold framed"
						onClick={share}
					>
						<PixelIcon name="share" />
						Share link
					</button>
				)}
				<button
					type="button"
					className={`phone-button framed ${share ? "" : "gold"}`}
					onClick={copy}
				>
					<PixelIcon name={copied ? "check" : "copy"} />
					{copied ? "Copied" : "Copy link"}
				</button>
			</div>
		</>
	);
};

/** What the button says: whether there is a link to send. */
const labels = {
	connecting: "Getting link…",
	unreachable: (
		<>
			<PixelIcon name="warn" />
			No link
		</>
	),
	reached: (
		<>
			<PixelIcon name="share" />
			Invite
		</>
	),
} satisfies Record<ServerStatus, ReactNode>;

type InviteButtonProps = {
	/** The link only works while it is reached. */
	server: ServerStatus;
	link: string;
	isAlone: boolean;
	isHost: boolean;
};

/** Opens a panel with the link to the Room. */
export const InviteButton = ({ server, link, ...who }: InviteButtonProps) => {
	const [isOpen, setOpen] = useState(false);
	return (
		<>
			<button
				type="button"
				className="phone-button framed phone-invite"
				disabled={server !== "reached"}
				onClick={() => setOpen(true)}
			>
				{labels[server]}
			</button>
			{/* It stays open when the server stops answering, and says so. */}
			{isOpen && (
				<Panel title="Invite friends" onClose={() => setOpen(false)}>
					{server === "reached" ? (
						<Link link={link} />
					) : (
						<p role="status">{aboutNoLink({ server, ...who })}</p>
					)}
				</Panel>
			)}
		</>
	);
};
