/**
 * Something that changes, and tells whoever watches it. React reads it with
 * `useSyncExternalStore`, or changes an element's style without rendering.
 */
export class Watched<Value> {
	private value: Value;
	private readonly listeners = new Set<() => void>();

	constructor(value: Value) {
		this.value = value;
	}

	/** What it is now. It is the same object until the next `set`. */
	readonly get = () => this.value;

	/** Calls the listener after every change. Returns what stops it. */
	readonly watch = (listener: () => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	set(value: Value) {
		if (Object.is(value, this.value)) return;
		this.value = value;
		for (const listener of this.listeners) listener();
	}
}

/** Something that is there for `ms` after it is shown, and then it is null. */
export class ShownForMoment<Value> extends Watched<Value | null> {
	private readonly ms: number;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(ms: number) {
		super(null);
		this.ms = ms;
	}

	/** Takes the place of what was shown before, for the full time. */
	show(value: Value) {
		this.clear();
		this.set(value);
		this.timer = setTimeout(() => this.set(null), this.ms);
	}

	clear() {
		clearTimeout(this.timer);
		this.set(null);
	}
}
