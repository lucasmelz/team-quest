import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { appRoutes } from "./app/routes";
import "./index.css";

const router = createHashRouter(
	appRoutes({
		// Only for development, to try something out without a Room.
		loadGame: import.meta.env.DEV
			? async () => (await import("./game/main")).openGame
			: undefined,
		// Phaser is only downloaded once a game opens.
		loadOnlineGame: async () => (await import("./game/main")).openOnlineGame,
		// And PeerJS once a Room does.
		openRoom: async (id) => (await import("./online/openRoom")).openRoom(id),
	}),
);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
