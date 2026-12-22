import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { appRoutes } from "./app/routes";
import "./index.css";

const router = createHashRouter(
	appRoutes({
		// Phaser is only downloaded once a game opens.
		loadGame: async () => (await import("./game/main")).openGame,
	}),
);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
