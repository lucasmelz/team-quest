import type { HeroInput } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import { Watched } from "../Watched";
import type { TouchTarget } from "./touches";

/** How far the thumb has to go before the Hero walks, in CSS pixels. */
export const DEAD_ZONE = 10;

type Direction = Pick<HeroInput, "moveX" | "moveY">;

/** `centre` is where the thumb came down, or null while there is none. */
export type JoystickView = Direction & { centre: Point | null };

const AT_REST: JoystickView = { centre: null, moveX: 0, moveY: 0 };

/** The nearest of the eight directions, or none close to the centre. */
const directionOf = (x: number, y: number): Direction => {
	if (Math.hypot(x, y) < DEAD_ZONE) return { moveX: 0, moveY: 0 };
	const eighth = Math.PI / 4;
	const angle = Math.round(Math.atan2(y, x) / eighth) * eighth;
	const sign = (value: number) => (value > 0.5 ? 1 : value < -0.5 ? -1 : 0);
	return { moveX: sign(Math.cos(angle)), moveY: sign(Math.sin(angle)) };
};

/** Walks for as long as a thumb is away from where it came down. */
export class Joystick implements TouchTarget {
	/** For drawing it. It only changes with the direction. */
	readonly view = new Watched<JoystickView>(AT_REST);
	private touch: number | null = null;

	down(id: number, at: Point) {
		if (this.touch !== null) return;
		this.touch = id;
		this.view.set({ centre: at, moveX: 0, moveY: 0 });
	}

	move(id: number, at: Point) {
		const { centre, moveX, moveY } = this.view.get();
		if (id !== this.touch || !centre) return;
		const next = directionOf(at.x - centre.x, at.y - centre.y);
		if (next.moveX === moveX && next.moveY === moveY) return;
		this.view.set({ centre, ...next });
	}

	up(id: number) {
		if (id === this.touch) this.letGo();
	}

	cancel(id: number) {
		this.up(id);
	}

	letGo() {
		this.touch = null;
		this.view.set(AT_REST);
	}
}
