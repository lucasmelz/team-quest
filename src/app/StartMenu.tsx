import { Link } from "react-router";

/** The start menu at `#/`. */
export const StartMenu = () => (
	<main className="start-menu">
		<h1>Team Quest</h1>
		<Link to="/practice" className="button">
			Practice
		</Link>
	</main>
);
