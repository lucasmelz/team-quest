import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";

/** A running game, drawn inside the element it was opened in. */
export type OpenedGame = { destroy: () => void };
export type LoadGame = () => Promise<(parent: HTMLElement) => OpenedGame>;

/** Runs the game at `#/practice` for as long as the player stays there. */
export const PracticeRoute = ({ loadGame }: { loadGame: LoadGame }) => {
	const parentRef = useRef<HTMLDivElement>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		const parent = parentRef.current;
		if (!parent) return;

		let left = false;
		let game: OpenedGame | undefined;
		loadGame()
			.then((openGame) => {
				// The player may have left while the game was still loading.
				if (!left) game = openGame(parent);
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
		</main>
	);
};
