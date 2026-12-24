import { balance } from "../../src/sim/balance.ts";

/** Every number of the rules. */
export type Numbers = typeof balance;

const isGroup = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

/** Every number by its place, such as `knight.health`. */
const flatten = (value: unknown, path = ""): [string, unknown][] =>
	isGroup(value)
		? Object.entries(value).flatMap(([name, inner]) =>
				flatten(inner, path ? `${path}.${name}` : name),
			)
		: [[path, value]];

const placesOf = (numbers: unknown) =>
	flatten(numbers)
		.map(([place]) => place)
		.sort();

/**
 * Makes the rules go by saved numbers from now on, instead of those in
 * `balance.ts`. Many modules copy numbers as they load, so this only works
 * before anything else from `src/sim/` is imported.
 *
 * It refuses numbers that today's rules don't have, or that lack some.
 */
export const useNumbers = (saved: unknown, current: object = balance) => {
	const [then, now] = [placesOf(saved), placesOf(current)];
	const odd = [
		...then.filter((place) => !now.includes(place)),
		...now.filter((place) => !then.includes(place)),
	];
	if (odd.length > 0) {
		throw new Error(`These numbers don't fit today's rules: ${odd.join(", ")}`);
	}
	const copy = (from: Record<string, unknown>, to: Record<string, unknown>) => {
		for (const [name, value] of Object.entries(from)) {
			const inner = to[name];
			if (isGroup(value) && isGroup(inner)) copy(value, inner);
			else to[name] = value;
		}
	};
	copy(saved as Record<string, unknown>, current as Record<string, unknown>);
};

/** Each number that differs, such as `knight.health: 700 → 650`. */
export const differences = (from: unknown, to: unknown): string[] => {
	const after = new Map(flatten(to));
	return flatten(from)
		.filter(([place, value]) => after.get(place) !== value)
		.map(([place, value]) => `${place}: ${value} → ${after.get(place)}`);
};
