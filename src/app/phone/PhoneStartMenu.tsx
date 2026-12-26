import { Link } from "react-router";
import { sceneryStyle } from "../scenery";
import { PhoneMuteButton } from "./PhoneMuteButton";

/** The start menu on a phone. */
export const PhoneStartMenu = ({ onPlay }: { onPlay: () => void }) => (
	<main className="phone-start scenery" style={sceneryStyle("start")}>
		<h1>Team Quest</h1>
		<p>Play with up to five friends, with bots, or with both.</p>
		<button
			type="button"
			className="phone-button gold framed"
			onClick={onPlay}
		>
			Play
		</button>
		<div className="phone-corners">
			<PhoneMuteButton dark />
			<Link to="/credits" className="phone-button dark framed">
				Credits
			</Link>
		</div>
	</main>
);
