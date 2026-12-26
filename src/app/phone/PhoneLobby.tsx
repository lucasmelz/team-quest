import type { LobbyProps } from "../Lobby";
import { optionsInLobby } from "../heroOptions";
import { aboutNoServer } from "../invite";
import { WAITING } from "../matchSettings";
import { difficultyNames, sizeName } from "../names";
import { InviteButton } from "./InviteButton";
import { PhoneLobbyScreen } from "./PhoneLobbyScreen";
import { SettingsButton } from "./SettingsButton";

/** The note for a Host. The wake lock can't help once they are in another app. */
const KEEP_OPEN =
	"Keep this page open and your screen on. The match runs on your phone.";

/** The lobby on a phone. It offers the same as the one for computers. */
export const PhoneLobby = ({ server, link, onRename, ...room }: LobbyProps) => {
	const { players, playerId, settings, host } = room;
	const who = { isAlone: players.length === 1, isHost: host !== null };
	const problem = server === "unreachable" ? aboutNoServer(who) : null;
	return (
		<PhoneLobbyScreen
			options={optionsInLobby(room)}
			take="Take"
			player={players.find(({ id }) => id === playerId)}
			onRename={onRename}
			invite={<InviteButton server={server} link={link} {...who} />}
			bar={
				host ? (
					<>
						<SettingsButton players={players} settings={settings} host={host} />
						{/* Always there, so that screen readers notice the text. */}
						<p
							role="status"
							className="phone-note"
							data-problem={problem !== null || undefined}
						>
							{problem ?? KEEP_OPEN}
						</p>
						<button
							type="button"
							className="phone-button gold framed phone-start-match"
							onClick={host.start}
						>
							Start
						</button>
					</>
				) : (
					<>
						<p className="phone-summary">
							{sizeName(settings.teamSize)}, bots on{" "}
							{difficultyNames[settings.difficulty]}
						</p>
						<p
							role="status"
							className={problem ? "phone-note" : undefined}
							data-problem={problem !== null || undefined}
						>
							{problem} {WAITING}
						</p>
					</>
				)
			}
		/>
	);
};
