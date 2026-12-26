import type { Point } from "../../sim/tileGrid";
import { Watched } from "../Watched";
import type { TouchTarget } from "./touches";

type TapOptions = {
	/** Whether a place on the screen belongs to the button. */
	contains: (at: Point) => boolean;
	/** Asked when a finger comes down. If not, that touch does nothing. */
	canPress: () => boolean;
	onTap: () => void;
};

/**
 * A button that does something once, when the finger lifts from it. Nothing
 * comes of a touch that has slid off, or that ended in any other way. The
 * browser's own click doesn't come while another finger is down.
 */
export class TapButton implements TouchTarget {
	readonly isPressed = new Watched(false);
	private readonly options: TapOptions;
	private touch: number | null = null;

	constructor(options: TapOptions) {
		this.options = options;
	}

	down(id: number) {
		if (this.touch !== null || !this.options.canPress()) return;
		this.touch = id;
		this.isPressed.set(true);
	}

	move(id: number, at: Point) {
		if (id === this.touch) this.isPressed.set(this.options.contains(at));
	}

	up(id: number) {
		if (id !== this.touch) return;
		const isOn = this.isPressed.get();
		this.letGo();
		if (isOn) this.options.onTap();
	}

	cancel(id: number) {
		if (id === this.touch) this.letGo();
	}

	readonly letGo = () => {
		this.touch = null;
		this.isPressed.set(false);
	};
}
