import { Link, useNavigate } from "react-router";
import { hostNewRoom } from "../online/hostedRoom";
import { MuteButton } from "./MuteButton";
import { PhoneStartMenu } from "./phone/PhoneStartMenu";
import { goFullScreen } from "./phone/fullScreen";
import { useScreen } from "./phone/useScreen";
import { sceneryStyle } from "./scenery";

/** The start menu at `#/`. */
export const StartMenu = () => {
	const navigate = useNavigate();
	const { phone } = useScreen();
	const onPlay = () => {
		void goFullScreen();
		void navigate(`/room/${hostNewRoom()}`);
	};
	if (phone) return <PhoneStartMenu onPlay={onPlay} />;
	return (
		<main className="start-menu scenery" style={sceneryStyle("start")}>
			<h1>Team Quest</h1>
			<p>Play with up to five friends, with bots, or with both.</p>
			<button type="button" className="button framed" onClick={onPlay}>
				Play
			</button>
			<div className="corners">
				<MuteButton />
				<Link to="/credits" className="small-button">
					Credits
				</Link>
			</div>
		</main>
	);
};
