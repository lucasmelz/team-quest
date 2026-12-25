import type { ReactNode } from "react";
import { sceneryStyle } from "./scenery";

type LobbyScreenProps = {
	/** Next to the title: the player's name, and the link to the Room. */
	fields: ReactNode;
	/** The Heroes of both teams. */
	teams: ReactNode;
	/** The bar at the bottom. */
	bar: ReactNode;
};

/** Where someone picks a Hero, before a match or during one. */
export const LobbyScreen = ({ fields, teams, bar }: LobbyScreenProps) => (
	<main className="lobby scenery" style={sceneryStyle("lobby")}>
		<header>
			<h1>Choose your Hero</h1>
			<div className="lobby-fields">{fields}</div>
		</header>
		<div className="teams">{teams}</div>
		<footer>{bar}</footer>
	</main>
);
