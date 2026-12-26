import { useEffect } from "react";
import { Outlet, useMatch } from "react-router";
import { TurnYourPhone } from "./TurnYourPhone";
import { goFullScreen, leaveFullScreen } from "./fullScreen";
import { useScreen } from "./useScreen";

/**
 * Fills the screen in a Room and nowhere else. **Play** already does, but a Guest
 * comes in by a link, and a Host may have refreshed the page. For them, the first
 * tap on a button does it.
 */
const useFullScreen = (phone: boolean) => {
	const inRoom = useMatch("/room/:id") !== null;
	useEffect(() => {
		if (!inRoom) void leaveFullScreen();
	}, [inRoom]);
	useEffect(() => {
		if (!phone || !inRoom) return;
		let done = false;
		// After the button's own work: a browser may allow only one of the two for
		// a tap, and sharing the link matters more. The next tap tries again.
		const onClick = async ({ target }: MouseEvent) => {
			if (done || !(target instanceof Element && target.closest("button"))) return;
			if (await goFullScreen()) done = true;
		};
		window.addEventListener("click", onClick);
		return () => window.removeEventListener("click", onClick);
	}, [phone, inRoom]);
};

/**
 * Around every screen of the app. While a phone is upright, "Turn your phone"
 * covers all of it, but what is beneath stays: the Room and the match go on.
 */
export const PhoneFrame = () => {
	const { phone, upright } = useScreen();
	useFullScreen(phone);
	return (
		<>
			{/* Always the same element, or a turn would start the screen anew. */}
			<div className={phone ? "app on-phone" : "app"} inert={upright}>
				<Outlet />
			</div>
			{upright && <TurnYourPhone />}
		</>
	);
};
