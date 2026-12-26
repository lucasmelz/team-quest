import { useSyncExternalStore } from "react";
import { type Screen, currentScreen, watchScreen } from "./screen";

/** The screen as it is now, and again after every change. */
export const useScreen = (): Screen =>
	useSyncExternalStore(watchScreen, currentScreen);
