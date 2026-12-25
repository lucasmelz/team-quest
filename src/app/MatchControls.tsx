import { Link } from "react-router";
import { MuteButton } from "./MuteButton";

/** What a player can always do during a match, above everything else. */
export const MatchControls = () => (
	<div className="match-controls">
		<Link to="/" className="small-button">
			Leave
		</Link>
		<MuteButton inMatch />
	</div>
);
