import { Link, useNavigate } from "react-router";
import { hostNewRoom } from "../online/hostedRoom";

/** The start menu at `#/`. */
export const StartMenu = () => {
	const navigate = useNavigate();
	return (
		<main className="screen">
			<h1>Team Quest</h1>
			<button
				type="button"
				className="button"
				onClick={() => void navigate(`/room/${hostNewRoom()}`)}
			>
				Play with friends
			</button>
			<Link to="/practice" className="button">
				Practice
			</Link>
		</main>
	);
};
