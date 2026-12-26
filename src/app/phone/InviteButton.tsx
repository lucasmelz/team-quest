import { useState } from "react";
import type { ServerStatus } from "../../online/session/room";
import { PixelIcon } from "../icons";
import { aboutNoLink, useCopy } from "../invite";
import { Panel } from "./Panel";

const Link = ({ link }: { link: string }) => {
	const { copied, copy } = useCopy(link);
	return (
		<>
			<p>
				Send the link to up to five friends. They play in the browser, with
				nothing to install.
			</p>
			<div className="phone-link">
				<input
					aria-label="Link to this Room"
					readOnly
					value={link}
					onFocus={(event) => event.currentTarget.select()}
				/>
				<button
					type="button"
					className="phone-button gold framed"
					onClick={copy}
				>
					<PixelIcon name={copied ? "check" : "copy"} />
					{copied ? "Copied" : "Copy link"}
				</button>
			</div>
		</>
	);
};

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
				onClick={() => setOpen(true)}
			>
				<PixelIcon name="share" />
				Invite
			</button>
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
