import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { stepOfTime } from "../game/match/matchTime";
import type { EndedMatch } from "../game/scenes/MatchScene";
import { PLAYER_TEAM, type PracticeOptions } from "../game/scenes/practiceOptions";
import type { Difficulty } from "../sim/bots";
import { SEATS } from "../sim/seats";
import type { HeroClass } from "../sim/state";
import { LoadingScreen } from "./LoadingScreen";
import { MatchControls } from "./MatchControls";
import { PracticePanel } from "./PracticePanel";
import { Results } from "./Results";
import { MatchMenu, useMatchMenu } from "./phone/MatchMenu";
import { MatchOverlay } from "./phone/MatchOverlay";
import { gameLook, usePhoneLink } from "./phone/usePhoneLink";
import { useLoading } from "./useLoading";

/** A running game, drawn inside the element it was opened in. */
export type OpenedGame = { restart: () => void; destroy: () => void };
export type OpenGame = (
	parent: HTMLElement,
	options: PracticeOptions,
) => OpenedGame;
export type LoadGame = () => Promise<OpenGame>;

/** An amount such as 5000, or 0 if it is none. */
const goldFrom = (text: string | null) =>
	/^\d{1,5}$/.test(text ?? "") ? Number(text) : 0;

const CLASSES: readonly HeroClass[] = ["knight", "archer", "mage"];
const classFrom = (text: string | null) =>
	CLASSES.find((heroClass) => heroClass === text);

/**
 * Runs the game at `#/practice` for as long as the player stays there. With
 * `#/practice?time=11:50`, matches start at that time instead of 0:00, and with
 * `#/practice?gold=5000`, the player has that much gold at the start.
 * `#/practice?class=mage` picks the class, which is the only way on a phone.
 */
export const PracticeRoute = ({ loadGame }: { loadGame: LoadGame }) => {
	const parentRef = useRef<HTMLDivElement>(null);
	const gameRef = useRef<OpenedGame>(undefined);
	const [failed, setFailed] = useState(false);
	const [ended, setEnded] = useState<EndedMatch | null>(null);
	const { isLoading, progress, onProgress, onReady } = useLoading();
	const [search] = useSearchParams();
	const startStep = stepOfTime(search.get("time"));
	const startGold = goldFrom(search.get("gold"));
	const [chosenClass, setChosenClass] = useState<HeroClass>();
	const heroClass = chosenClass ?? classFrom(search.get("class")) ?? "archer";
	const heroClassRef = useRef(heroClass);
	const [difficulty, setDifficulty] = useState<Difficulty>("medium");
	const difficultyRef = useRef(difficulty);
	const phone = usePhoneLink();
	const menu = useMatchMenu();

	useEffect(() => {
		heroClassRef.current = heroClass;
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
					getHeroClass: () => heroClassRef.current,
					getDifficulty: () => difficultyRef.current,
					onEnded: setEnded,
					onProgress,
					onReady,
					startStep,
					startGold,
					phone,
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
	}, [loadGame, startStep, startGold, onProgress, onReady, phone]);

	return (
		<main>
			<div ref={parentRef} {...gameLook(phone)} />
			{phone && (
				<MatchOverlay link={phone} isBlocked={ended !== null || menu.isOpen} />
			)}
			{failed && (
				<p role="alert" className="game-message">
					The game could not load. Check your connection and reload the page.
				</p>
			)}
			{ended && (
				<Results {...ended}>
					<button
						type="button"
						className="button framed"
						onClick={() => gameRef.current?.restart()}
					>
						Play again
					</button>
				</Results>
			)}
			{!phone && (
				<PracticePanel
					heroClass={heroClass}
					difficulty={difficulty}
					onDifficultyChange={setDifficulty}
					onClassChange={setChosenClass}
				/>
			)}
			{isLoading && !failed && (
				<LoadingScreen
					team={PLAYER_TEAM}
					heroClass={heroClass}
					seats={SEATS}
					canPause={false}
					progress={progress}
				/>
			)}
			{phone ? <MatchMenu {...menu} /> : <MatchControls />}
		</main>
	);
};
