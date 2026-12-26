/**
 * For how many more inputs the aim of a press stays. If the Host skips an input,
 * its buttons count with the aim of the next one (see `inputs.ts`), and a thumb
 * is gone by then. A mouse stays where it is.
 */
export const KEEPS_AIM = 5;

/** The aim of a press, for its input and for those right after it. */
export class KeptAim {
	private aim = 0;
	private inputs = 0;

	keep(aim: number) {
		this.aim = aim;
		this.inputs = 1 + KEEPS_AIM;
	}

	/** Null if the last press was long enough ago. */
	get current() {
		return this.inputs > 0 ? this.aim : null;
	}

	/** The same, for one input. */
	take() {
		const { current } = this;
		if (current !== null) this.inputs--;
		return current;
	}
}
