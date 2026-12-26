import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { appRoutes } from "./app/routes";
import { troubleFrom } from "./online/session/poorConnection";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/jersey-10/400.css";
import "@fontsource/jersey-20/400.css";
import "./index.css";
import "./app/phone/phone.css";
import "./app/phone/screens.css";
import "./app/phone/match.css";
import "./app/phone/hud.css";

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
			if (!import.meta.env.DEV) return openRoom(id);
			// Only for development, such as `#/room/<id>?delay=150` or `?relay=only`.
			const query = new URLSearchParams(location.hash.split("?")[1]);
			return openRoom(id, {
				trouble: troubleFrom(query),
				onlyRelay: query.get("relay") === "only",
			});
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
