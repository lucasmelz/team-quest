import { useState } from "react";
import { type PhoneLink, createPhoneLink } from "../../game/phoneLink";
import { sceneryStyle } from "../scenery";
import { currentScreen } from "./screen";

/**
 * What connects a match with the controls on the page, or nothing if this isn't
 * a phone. A match goes on as it began, whatever happens to the screen.
 */
export const usePhoneLink = (): PhoneLink | undefined =>
	useState(() => (currentScreen().phone ? createPhoneLink() : undefined))[0];

/** What the element around the game looks like: on a phone, with a forest. */
export const gameLook = (link: PhoneLink | undefined) =>
	link
		? { className: "game phone-game", style: sceneryStyle("side") }
		: { className: "game" };
