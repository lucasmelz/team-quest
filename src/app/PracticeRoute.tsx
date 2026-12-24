import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { type Loadout, defaultGear, withNextItem } from "../game/characters/gear";
import { stepOfTime } from "../game/match/matchTime";
import type { EndedMatch } from "../game/scenes/MatchScene";
import type { PracticeOptions } from "../game/scenes/Practice";
import type { Difficulty } from "../sim/bots";
import { LoadoutPanel } from "./LoadoutPanel";
import { Results } from "./Results";

/** A running game, drawn inside the element it was opened in. */
export type OpenedGame = { restart: () => void; destroy: () => void };
export type OpenGame = (
	parent: HTMLElement,
	options: PracticeOptions,
) => OpenedGame;
export type LoadGame = () => Promise<OpenGame>;

/**
 * Runs the game at `#/practice` for as long as the player stays there. With
 * `#/practice?time=11:50`, matches start at that time instead of 0:00.
 */
export const PracticeRoute = ({ loadGame }: { loadGame: LoadGame }) => {
	const parentRef = useRef<HTMLDivElement>(null);
	const gameRef = useRef<OpenedGame>(undefined);
	const [failed, setFailed] = useState(false);
	const [ended, setEnded] = useState<EndedMatch | null>(null);
	const [search] = useSearchParams();
	const startStep = stepOfTime(search.get("time"));
	const [heroClass, setHeroClass] = useState<Loadout["heroClass"]>("archer");
	const [gear, setGear] = useState(defaultGear);
	const loadout = { heroClass, gear: gear[heroClass] };
	const loadoutRef = useRef<Loadout>(loadout);
	const [difficulty, setDifficulty] = useState<Difficulty>("normal");
	const difficultyRef = useRef(difficulty);

	useEffect(() => {
		loadoutRef.current = loadout;
		difficultyRef.current = difficulty;
	});

	useEffect(() => {
		const parent = parentRef.current;
		if (!parent) return;

		let left = false;
		loadGame()
			.then((openGame) => {
				// The player may have left while the game was still loading.
				if (left) return;
				gameRef.current = openGame(parent, {
					getLoadout: () => loadoutRef.current,
					getDifficulty: () => difficultyRef.current,
					onEnded: setEnded,
					startStep,
				});
			})
			.catch((error: unknown) => {
				console.error(error);
				if (!left) setFailed(true);
			});

		return () => {
			left = true;
			gameRef.current?.destroy();
			gameRef.current = undefined;
			setEnded(null);
		};
	}, [loadGame, startStep]);

	return (
		<main>
			<div ref={parentRef} className="game" />
			{failed && (
				<p role="alert" className="game-message">
					The game could not load. Check your connection and reload the page.
				</p>
			)}
			{ended && (
				<Results {...ended}>
					<button
						type="button"
						className="button"
						onClick={() => gameRef.current?.restart()}
					>
						Play again
					</button>
				</Results>
			)}
			<Link to="/" className="leave-game">
				Leave
			</Link>
			<LoadoutPanel
				loadout={loadout}
				difficulty={difficulty}
				onDifficultyChange={setDifficulty}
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
