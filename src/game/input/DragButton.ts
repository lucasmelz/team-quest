import type { Point } from "../../sim/tileGrid";
import { Watched } from "../Watched";
import type { TouchTarget } from "./touches";

/** After this much of a drag, the player aims by hand. In CSS pixels. */
export const DRAG_STARTS = 16;
/** Closer than this to the start, the thumb is back. */
export const BACK_WITHIN = 22;

export type Drag = {
	/**
	 * `pressed` until the thumb has moved, then `out` while it aims by hand, and
	 * `back` when it has returned to where it came down.
	 */
	stage: "pressed" | "out" | "back";
	/** From where the thumb came down to where it is. */
	x: number;
	y: number;
};

type Handlers = {
	/** Asked first. If not, the button ignores the whole touch. */
	canPress?: () => boolean;
	down?: () => void;
	/** The thumb was lifted. `drag` is what it was doing until then. */
	up?: (drag: Drag) => void;
	/** The touch ended in any other way, so nothing should come of it. */
	cancel?: () => void;
};

/** Where a drag points, or null if the player doesn't aim by hand. */
export const handAim = ({ stage, x, y }: Drag): number | null =>
	stage === "out" ? Math.atan2(y, x) : null;

/** A button to press, or to drag from to aim by hand. */
export class DragButton implements TouchTarget {
	/** For drawing it. It is null while nobody touches the button. */
	readonly view = new Watched<Drag | null>(null);
	private readonly handlers: Handlers;
	private touch: { id: number; from: Point; wasFar: boolean } | null = null;

	constructor(handlers: Handlers = {}) {
		this.handlers = handlers;
	}

	down(id: number, at: Point) {
		if (this.touch || this.handlers.canPress?.() === false) return;
		this.touch = { id, from: at, wasFar: false };
		this.view.set({ stage: "pressed", x: 0, y: 0 });
		this.handlers.down?.();
	}

	move(id: number, at: Point) {
		const { touch } = this;
		const drag = this.view.get();
		if (touch?.id !== id || !drag) return;
		const [x, y] = [at.x - touch.from.x, at.y - touch.from.y];
		this.view.set({ stage: this.stageAt(Math.hypot(x, y), drag), x, y });
	}

	up(id: number) {
		const drag = this.view.get();
		if (this.touch?.id !== id || !drag) return;
		this.end();
		this.handlers.up?.(drag);
	}

	cancel(id: number) {
		if (this.touch?.id === id) this.letGo();
	}

	letGo() {
		if (!this.touch) return;
		this.end();
		this.handlers.cancel?.();
	}

	/**
	 * A drag starts closer to the centre than where the thumb is back again. So
	 * on its way out, it isn't back until it has been further away than that.
	 */
	private stageAt(distance: number, { stage }: Drag): Drag["stage"] {
		if (!this.touch) return stage;
		if (distance >= BACK_WITHIN) this.touch.wasFar = true;
		const isOut = this.touch.wasFar
			? distance >= BACK_WITHIN
			: distance > DRAG_STARTS;
		if (isOut) return "out";
		return stage === "pressed" ? "pressed" : "back";
	}

	private end() {
		this.touch = null;
		this.view.set(null);
	}
}
