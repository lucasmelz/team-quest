import { Navigate, type RouteObject } from "react-router";
import { type LoadGame, PracticeRoute } from "./PracticeRoute";
import { StartMenu } from "./StartMenu";

type AppOptions = {
	/** Loads the Phaser game: the real one in the app, a stand-in in tests. */
	loadGame: LoadGame;
};

/** Every screen of the app, each with its own hash URL. */
export const appRoutes = ({ loadGame }: AppOptions): RouteObject[] => [
	{ path: "/", element: <StartMenu /> },
	// Temporary: the prototype, until matches replace it.
	{ path: "/practice", element: <PracticeRoute loadGame={loadGame} /> },
	{ path: "*", element: <Navigate to="/" replace /> },
];
