import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { type Loadout, defaultGear, withNextItem } from "../game/characters/gear";
import { LoadoutPanel } from "./LoadoutPanel";

/** A running game, drawn inside the element it was opened in. */
export type OpenedGame = { destroy: () => void };
/** The game asks `getLoadout` before every frame, so changes show at once. */
export type OpenGame = (
	parent: HTMLElement,
	getLoadout: () => Loadout,
) => OpenedGame;
export type LoadGame = () => Promise<OpenGame>;

/** Runs the game at `#/practice` for as long as the player stays there. */
export const PracticeRoute = ({ loadGame }: { loadGame: LoadGame }) => {
	const parentRef = useRef<HTMLDivElement>(null);
	const [failed, setFailed] = useState(false);
	const [heroClass, setHeroClass] = useState<Loadout["heroClass"]>("archer");
	const [gear, setGear] = useState(defaultGear);
	const loadout = { heroClass, gear: gear[heroClass] };
	const loadoutRef = useRef<Loadout>(loadout);

	useEffect(() => {
		loadoutRef.current = loadout;
	});

	useEffect(() => {
		const parent = parentRef.current;
		if (!parent) return;

		let left = false;
		let game: OpenedGame | undefined;
		loadGame()
			.then((openGame) => {
				// The player may have left while the game was still loading.
				if (!left) game = openGame(parent, () => loadoutRef.current);
			})
			.catch((error: unknown) => {
				console.error(error);
				if (!left) setFailed(true);
			});

		return () => {
			left = true;
			game?.destroy();
		};
	}, [loadGame]);

	return (
		<main>
			<div ref={parentRef} className="game" />
			{failed && (
				<p role="alert" className="game-message">
					The game could not load. Check your connection and reload the page.
				</p>
			)}
			<Link to="/" className="leave-game">
				Leave
			</Link>
			<LoadoutPanel
				loadout={loadout}
				onClassChange={setHeroClass}
				onNextItem={(slot) =>
					setGear((current) => ({
						...current,
						[heroClass]: withNextItem(
							{ heroClass, gear: current[heroClass] },
							slot,
						),
					}))
				}
			/>
		</main>
	);
};
