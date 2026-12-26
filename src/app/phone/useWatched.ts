import { useSyncExternalStore } from "react";
import type { Watched } from "../../game/Watched";

/**
 * A part of something that may change with every frame. The component only
 * renders again when that part is another one, so `select` should give plain
 * values, or objects that stay the same.
 */
export const useWatched = <Value, Part>(
	source: Watched<Value>,
	select: (value: Value) => Part,
): Part => useSyncExternalStore(source.watch, () => select(source.get()));
