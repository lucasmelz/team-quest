import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { appRoutes } from "./app/routes";
import { troubleFrom } from "./online/session/poorConnection";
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
		openRoom: async (id) => {
			const { openRoom } = await import("./online/openRoom");
			// Only for development, such as `#/room/<id>?delay=150`.
			const trouble = import.meta.env.DEV
				? troubleFrom(new URLSearchParams(location.hash.split("?")[1]))
				: null;
			return openRoom(id, trouble);
		},
	}),
);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
