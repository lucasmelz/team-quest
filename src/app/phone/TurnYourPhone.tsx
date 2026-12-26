import { sceneryStyle } from "../scenery";
import { PixelIcon } from "../icons";

/** Covers everything while a phone is upright. */
export const TurnYourPhone = () => (
	<section
		className="turn-phone scenery"
		style={sceneryStyle("start")}
		aria-labelledby="turn-title"
	>
		<p className="turn-game">Team Quest</p>
		<div className="turn-panel framed">
			<div className="turn-picture" aria-hidden>
				<span className="turn-before framed" />
				<PixelIcon name="up" />
				<span className="turn-after framed" />
			</div>
			<h1 id="turn-title">Turn your phone</h1>
			<p>Team Quest plays sideways. Your Room will be here when you turn.</p>
			<p className="turn-help">
				Nothing happens? Turn off the rotation lock of your phone.
			</p>
		</div>
	</section>
);
