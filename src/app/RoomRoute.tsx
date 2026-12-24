import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useHref, useNavigate, useParams } from "react-router";
import type { EndedMatch } from "../game/scenes/MatchScene";
import type { OnlineOptions } from "../game/scenes/Online";
import { hostNewRoom } from "../online/hostedRoom";
import { saveName } from "../online/profile";
import type {
	Player,
	RoomProblem,
	RoomSession,
	RoomState,
} from "../online/session/room";
import { Lobby } from "./Lobby";
import { Results } from "./Results";
import { RoomClosed } from "./RoomClosed";
import { playerName } from "./names";

export type OpenRoom = (id: string) => Promise<RoomSession>;
/** Draws a match in the element. The result closes it. */
export type OpenOnlineGame = (
	parent: HTMLElement,
	options: OnlineOptions,
) => () => void;
export type LoadOnlineGame = () => Promise<OpenOnlineGame>;

const CONNECTING: RoomState = { phase: "connecting" };
const FAILED: RoomState = { phase: "closed", problem: "could-not-connect" };

/** Enters the Room for as long as the page shows it. */
const useRoom = (id: string, openRoom: OpenRoom) => {
	const [session, setSession] = useState<RoomSession | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let left = false;
		let opened: RoomSession | undefined;
		openRoom(id)
			.then((room) => {
				// The player may have left while the Room was still loading.
				if (left) room.leave();
				else setSession((opened = room));
			})
			.catch((error: unknown) => {
				console.error(error);
				if (!left) setFailed(true);
			});
		// A page that is closed doesn't clean up, and the browser may even keep it
		// asleep in case the player comes back. The others would wait for it.
		const onHide = () => opened?.leave();
		window.addEventListener("pagehide", onHide);
		return () => {
			left = true;
			window.removeEventListener("pagehide", onHide);
			opened?.leave();
			setSession(null);
			setFailed(false);
		};
	}, [id, openRoom]);

	const before = failed ? FAILED : CONNECTING;
	const state = useSyncExternalStore(
		session?.subscribe ?? (() => () => {}),
		session?.getState ?? (() => before),
	);
	return { session, state };
};

type OnlineMatchProps = {
	session: RoomSession;
	players: readonly Player[];
	/** The id of the player's own Hero. */
	heroId: number;
	loadGame: LoadOnlineGame;
};

/** One match of a Room, and its results. */
const OnlineMatch = ({
	session,
	players,
	heroId,
	loadGame,
}: OnlineMatchProps) => {
	const parentRef = useRef<HTMLDivElement>(null);
	const [failed, setFailed] = useState(false);
	const [ended, setEnded] = useState<EndedMatch | null>(null);

	useEffect(() => {
		const parent = parentRef.current;
		if (!parent) return;
		let left = false;
		let close: (() => void) | undefined;
		loadGame()
			.then((openGame) => {
				if (left) return;
				const { look, control } = session;
				close = openGame(parent, {
					playerId: heroId,
					look,
					control,
					onEnded: setEnded,
				});
			})
			.catch((error: unknown) => {
				console.error(error);
				if (!left) setFailed(true);
			});
		return () => {
			left = true;
			close?.();
		};
	}, [session, heroId, loadGame]);

	const { host } = session;
	const nameOf = (seat: number) => {
		const player = players.find((each) => each.seat === seat);
		// It also plays on for someone who left.
		return player ? playerName(player) : "Bot";
	};
	const names =
		ended && Object.fromEntries(ended.heroes.map(({ id }) => [id, nameOf(id)]));
	return (
		<>
			<div ref={parentRef} className="game" />
			{failed && (
				<p role="alert" className="game-message">
					The game could not load. Check your connection and reload the page.
				</p>
			)}
			{ended && names && (
				<Results {...ended} names={names}>
					{host ? (
						<button type="button" className="button" onClick={host.endMatch}>
							Back to the lobby
						</button>
					) : (
						<p>The Host can now take everyone back to the lobby.</p>
					)}
				</Results>
			)}
			<Link to="/" className="leave-game">
				Leave
			</Link>
		</>
	);
};

type RoomRouteProps = {
	openRoom: OpenRoom;
	loadGame: LoadOnlineGame;
};

/** A Room at `#/room/:id`, from entering it to leaving it. */
const Room = ({ id, openRoom, loadGame }: RoomRouteProps & { id: string }) => {
	const { session, state } = useRoom(id, openRoom);
	const link = new URL(useHref(`/room/${id}`), window.location.href).href;

	switch (state.phase) {
		case "connecting":
			return (
				<main className="screen">
					<h1>Connecting…</h1>
					<Link to="/" className="button">
						Leave
					</Link>
				</main>
			);
		case "lobby":
			return (
				session && (
					<Lobby
						{...state}
						link={link}
						onSit={session.sit}
						onRename={(name) => {
							saveName(name);
							session.rename(name);
						}}
						host={session.host}
					/>
				)
			);
		case "match": {
			const { match, players, playerId } = state;
			const heroId = players.find((player) => player.id === playerId)?.seat;
			return (
				<main>
					{session && heroId !== undefined && (
						<OnlineMatch
							key={match}
							session={session}
							players={players}
							heroId={heroId}
							loadGame={loadGame}
						/>
					)}
				</main>
			);
		}
		case "closed":
			return <ClosedRoom problem={state.problem} />;
	}
};

const ClosedRoom = ({ problem }: { problem: RoomProblem }) => {
	const navigate = useNavigate();
	return (
		<RoomClosed
			problem={problem}
			onRefresh={() => window.location.reload()}
			onNewRoom={() => void navigate(`/room/${hostNewRoom()}`)}
		/>
	);
};

export const RoomRoute = (props: RoomRouteProps) => {
	const { id = "" } = useParams();
	const [visit, setVisit] = useState(1);
	useEffect(() => {
		// Back from sleep, after it has left the Room: enters it again.
		const onShow = ({ persisted }: PageTransitionEvent) => {
			if (persisted) setVisit((last) => last + 1);
		};
		window.addEventListener("pageshow", onShow);
		return () => window.removeEventListener("pageshow", onShow);
	}, []);
	// Another id is another Room, with nothing left of this one.
	return <Room key={`${id} ${visit}`} id={id} {...props} />;
};
