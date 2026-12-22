const round = (value: number) => Math.round(value * 100) / 100;

const summarise = (values: number[]) => {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const at = (p: number) =>
		round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!);
	return {
		count: sorted.length,
		mean: round(sorted.reduce((sum, value) => sum + value, 0) / sorted.length),
		p50: at(0.5),
		p95: at(0.95),
		p99: at(0.99),
		max: at(1),
	};
};

/**
 * Something that should happen at a steady rate. The first gap after `pause`
 * isn't counted, so a gap belongs wholly to one phase of the run.
 */
class Beat {
	readonly gaps: number[] = [];
	#last: number | null = null;

	hit(now: number) {
		if (this.#last !== null) this.gaps.push(now - this.#last);
		this.#last = now;
	}

	pause() {
		this.#last = null;
	}

	summary() {
		const total = this.gaps.reduce((sum, gap) => sum + gap, 0);
		const over = (limit: number) =>
			this.gaps.filter((gap) => gap > limit).length;
		return {
			seconds: round(total / 1000),
			perSecond: total ? round((this.gaps.length / total) * 1000) : null,
			gapMs: summarise(this.gaps),
			// Guests draw 100 ms behind, so a longer gap leaves nothing to draw.
			gapsOver100ms: over(100),
			gapsOver250ms: over(250),
			gapsOver1000ms: over(1000),
		};
	}
}

export { Beat, round, summarise };
