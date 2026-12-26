import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
	Link,
	useBlocker,
	useHref,
	useNavigate,
	useParams,
} from "react-router";
import type { EndedMatch } from "../game/scenes/MatchScene";
import type { OnlineOptions } from "../game/scenes/Online";
import { hostNewRoom } from "../online/hostedRoom";
import { loadName, saveName } from "../online/profile";
import type {
	Pause,
	Player,
	RoomProblem,
	RoomSession,
	RoomState,
} from "../online/session/room";
import { SEATS } from "../sim/seats";
import { JoinMatch } from "./JoinMatch";
import { LeaveRoom } from "./LeaveRoom";
import { Lobby } from "./Lobby";
import { LoadingScreen } from "./LoadingScreen";
import { MatchControls } from "./MatchControls";
import { MatchPaused } from "./MatchPaused";
import { Results } from "./Results";
import { RoomClosed } from "./RoomClosed";
import { playerName } from "./names";
import { MatchOverlay } from "./phone/MatchOverlay";
import { gameLook, usePhoneLink } from "./phone/usePhoneLink";
import { MatchMenu, useMatchMenu } from "./phone/MatchMenu";
import {
	PhoneLeaveRoom,
	PhoneMatchPaused,
	PhoneReconnecting,
} from "./phone/Message";
import { PhoneJoinMatch } from "./phone/PhoneJoinMatch";
import { PhoneLobby } from "./phone/PhoneLobby";
import { useScreen } from "./phone/useScreen";
import { useScreenOn } from "./phone/wakeLock";
import { useLoading } from "./useLoading";

export type OpenRoom = (id: string) => Promise<RoomSession>;
/** Draws a match in the element. The result closes it. */
export type OpenOnlineGame = (
	parent: HTMLElement,
	options: OnlineOptions,
) => () => void;
export type LoadOnlineGame = () => Promise<OpenOnlineGame>;

const CONNECTING: RoomState = { phase: "connecting", waitingFor: null };
const FAILED: RoomState = { phase: "closed", problem: "not-loaded" };

/** Enters the Room for as long as the page shows it. */
const useRoom = (id: string, openRoom: OpenRoom) => {
	const [session, setSession] = useState<RoomSession | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let left = false;
		let opened: RoomSession | undefined;
		openRoom(id)
			.then((room) => {
				// The player may have left while the Room was still loading. They can
				// still come back to it.
				if (left) room.suspend();
				else setSession((opened = room));
			})
			.catch((error: unknown) => {
				console.error(error);
				if (!left) setFailed(true);
			});
		// A page that is closed doesn't clean up, and the browser may even keep it
		// asleep in case the player comes back. It could also be a refresh, and
		// then the Host goes on with the Room.
		const onHide = () => opened?.suspend();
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
	/** The Seats whose Heroes bots play now. */
	bots: readonly number[];
	/** The id of the player's own Hero. */
	heroId: number;
	/** Why the match stands still, or null while it goes on. */
	pause: Pause | null;
	/** Whether someone is in the Room who has no Hero yet. */
	isSomeoneChoosing: boolean;
	/** Whether the player is asked if they want to leave, above all of this. */
	isAsked: boolean;
	loadGame: LoadOnlineGame;
};

/** The Seats whose Heroes bots play now, for the game to ask at any time. */
const botsIn = ({ getState }: RoomSession) => {
	const state = getState();
	return state.phase === "match" ? state.bots : [];
};

/** One match of a Room, and its results. */
const OnlineMatch = ({
	session,
	players,
	bots,
	heroId,
	pause,
	isSomeoneChoosing,
	isAsked,
	loadGame,
}: OnlineMatchProps) => {
	const parentRef = useRef<HTMLDivElement>(null);
	const [failed, setFailed] = useState(false);
	const [ended, setEnded] = useState<EndedMatch | null>(null);
	const { isLoading, progress, onProgress, onReady } = useLoading();
	const phone = usePhoneLink();
	const menu = useMatchMenu();
	const MatchPausedHere = phone ? PhoneMatchPaused : MatchPaused;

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
					getBots: () => botsIn(session),
					onEnded: setEnded,
					onProgress,
					onReady,
					phone,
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
	}, [session, heroId, loadGame, onProgress, onReady, phone]);

	const { host } = session;
	useEffect(() => {
		// On a phone, the menu does it.
		if (!host || phone) return;
		const onKeyDown = ({ key, repeat }: KeyboardEvent) => {
			if (key === "Escape" && !repeat) host.setPaused(pause === null);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [host, pause, phone]);

	const isAlone = players.length === 1 && !isSomeoneChoosing;
	const onPause =
		host && isAlone && !ended && !pause ? () => host.setPaused(true) : undefined;
	const nameOf = (seat: number) => {
		const player = players.find((each) => each.seat === seat);
		// It also plays on for someone who left.
		return player ? playerName(player) : "Bot";
	};
	const own = SEATS.find(({ id }) => id === heroId);
	const names =
		ended && Object.fromEntries(ended.heroes.map(({ id }) => [id, nameOf(id)]));
	return (
		<>
			<div ref={parentRef} {...gameLook(phone)} />
			{phone && (
				<MatchOverlay
					link={phone}
					isBlocked={
						ended !== null || pause !== null || menu.isOpen || isAsked
					}
				/>
			)}
			{isLoading && !failed && own && (
				<LoadingScreen
					team={own.team}
					heroClass={own.heroClass}
					seats={SEATS.filter(
						({ id }) =>
							bots.includes(id) || players.some(({ seat }) => seat === id),
					)}
					canPause={host !== null}
					progress={progress}
				/>
			)}
			{failed && (
				<p role="alert" className="game-message">
					The game could not load. Check your connection and reload the page.
				</p>
			)}
			{ended && names && (
				<Results {...ended} names={names}>
					{host ? (
						<button
							type="button"
							className="button framed"
							onClick={host.endMatch}
						>
							Back to the lobby
						</button>
					) : (
						<p>The Host can now take everyone back to the lobby.</p>
					)}
				</Results>
			)}
			{phone && <MatchMenu {...menu} onPause={onPause} />}
			{pause && (
				<MatchPausedHere
					why={pause}
					isHost={host !== null}
					onGoOn={() => host?.setPaused(false)}
				/>
			)}
			{!phone && <MatchControls />}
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
	const { phone } = useScreen();
	// The match runs on the Host's phone, which stops with its screen.
	useScreenOn(
		phone &&
			session?.host != null &&
			(state.phase === "lobby" || state.phase === "match"),
	);
	const hasGuests = "players" in state && state.players.length > 1;
	// Whichever way the player leaves, such as with the browser's back button.
	const blocker = useBlocker(
		session?.host != null && (state.phase === "match" || hasGuests),
	);
	const isAsked = blocker.state === "blocked";
	const LeaveRoomHere = phone ? PhoneLeaveRoom : LeaveRoom;
	return (
		<>
			<RoomScreen
				id={id}
				session={session}
				state={state}
				isAsked={isAsked}
				loadGame={loadGame}
			/>
			{isAsked && (
				<LeaveRoomHere
					hasGuests={hasGuests}
					onLeave={blocker.proceed}
					onStay={blocker.reset}
				/>
			)}
		</>
	);
};

type RoomScreenProps = {
	id: string;
	session: RoomSession | null;
	state: RoomState;
	/** Whether the player is asked if they want to leave. */
	isAsked: boolean;
	loadGame: LoadOnlineGame;
};

/** Why it takes so long. */
const stillTrying = {
	server:
		"Still trying. The server that connects players isn't answering yet.",
	host: "Still trying to reach the Host.",
};

const HOST_GONE = "The Room ends if they aren't back within 30 seconds.";

/** What the Room shows now. */
const RoomScreen = ({
	id,
	session,
	state,
	isAsked,
	loadGame,
}: RoomScreenProps) => {
	const { phone } = useScreen();
	const LobbyHere = phone ? PhoneLobby : Lobby;
	const JoinMatchHere = phone ? PhoneJoinMatch : JoinMatch;
	const link = new URL(useHref(`/room/${id}`), window.location.href).href;
	const rename = (name: string) => {
		saveName(name);
		session?.rename(name);
	};

	switch (state.phase) {
		case "connecting":
			return (
				<main className="screen">
					<h1>Connecting…</h1>
					{/* Always there, so that screen readers notice the text. */}
					<p role="status">
						{state.waitingFor && stillTrying[state.waitingFor]}
					</p>
					<Link to="/" className="button other framed">
						Leave
					</Link>
				</main>
			);
		case "reconnecting":
			return phone ? (
				<main>
					<PhoneReconnecting text={HOST_GONE} />
				</main>
			) : (
				<main className="screen">
					<h1>Host reconnecting…</h1>
					<p role="alert">{HOST_GONE}</p>
					<Link to="/" className="button other framed">
						Leave
					</Link>
				</main>
			);
		case "lobby":
			return (
				session && (
					<LobbyHere
						{...state}
						link={link}
						onSit={session.sit}
						onRename={rename}
						host={session.host}
					/>
				)
			);
		case "choosing":
			return (
				session && (
					<JoinMatchHere
						{...state}
						name={loadName()}
						onSit={session.sit}
						onRename={rename}
					/>
				)
			);
		case "match": {
			const { match, players, bots, playerId, pause } = state;
			const { isSomeoneChoosing = false } = state;
			const heroId = players.find((player) => player.id === playerId)?.seat;
			return (
				<main>
					{session && heroId !== undefined && (
						<OnlineMatch
							key={match}
							session={session}
							players={players}
							bots={bots}
							heroId={heroId}
							pause={pause}
							isSomeoneChoosing={isSomeoneChoosing}
							isAsked={isAsked}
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
