import { Navigate, type RouteObject } from "react-router";
import { CreditsRoute, type LoadCredits } from "./CreditsRoute";
import { type LoadGame, PracticeRoute } from "./PracticeRoute";
import { PhoneFrame } from "./phone/PhoneFrame";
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
	/** Loads the credits. Only tests need another way than the usual one. */
	loadCredits?: LoadCredits;
};

const loadAllCredits: LoadCredits = async () =>
	(await import("./credits/allCredits")).creditSections;

/** Every screen of the app, each with its own hash URL. */
export const appRoutes = ({
	loadGame,
	loadOnlineGame,
	openRoom,
	loadCredits = loadAllCredits,
}: AppOptions): RouteObject[] => [
	{
		element: <PhoneFrame />,
		children: [
			{ path: "/", element: <StartMenu /> },
			{
				path: "/room/:id",
				element: <RoomRoute openRoom={openRoom} loadGame={loadOnlineGame} />,
			},
			{ path: "/credits", element: <CreditsRoute loadCredits={loadCredits} /> },
			...(loadGame
				? [{ path: "/practice", element: <PracticeRoute loadGame={loadGame} /> }]
				: []),
			{ path: "*", element: <Navigate to="/" replace /> },
		],
	},
];
