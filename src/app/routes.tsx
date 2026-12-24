import { Navigate, type RouteObject } from "react-router";
import { type LoadGame, PracticeRoute } from "./PracticeRoute";
import { type LoadOnlineGame, type OpenRoom, RoomRoute } from "./RoomRoute";
import { StartMenu } from "./StartMenu";

type AppOptions = {
	/**
	 * Loads the Phaser game for a practice match. Without it, there is no page for
	 * that.
	 */
	loadGame?: LoadGame | undefined;
	/**
	 * Loads the Phaser game for a match in a Room: the real one in the app, a
	 * stand-in in tests.
	 */
	loadOnlineGame: LoadOnlineGame;
	/** Enters a Room: over PeerJS in the app, and a stand-in in tests. */
	openRoom: OpenRoom;
};

/** Every screen of the app, each with its own hash URL. */
export const appRoutes = ({
	loadGame,
	loadOnlineGame,
	openRoom,
}: AppOptions): RouteObject[] => [
	{ path: "/", element: <StartMenu /> },
	{
		path: "/room/:id",
		element: <RoomRoute openRoom={openRoom} loadGame={loadOnlineGame} />,
	},
	...(loadGame
		? [{ path: "/practice", element: <PracticeRoute loadGame={loadGame} /> }]
		: []),
	{ path: "*", element: <Navigate to="/" replace /> },
];
