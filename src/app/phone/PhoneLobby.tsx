import type { LobbyProps } from "../Lobby";
import { optionsInLobby } from "../heroOptions";
import { WAITING } from "../matchSettings";
import { difficultyNames, sizeName } from "../names";
import { InviteButton } from "./InviteButton";
import { PhoneLobbyScreen } from "./PhoneLobbyScreen";
import { SettingsButton } from "./SettingsButton";

/** The lobby on a phone. It offers the same as the one for computers. */
export const PhoneLobby = ({ server, link, onRename, ...room }: LobbyProps) => {
	const { players, playerId, settings, host } = room;
	return (
		<PhoneLobbyScreen
			options={optionsInLobby(room)}
			take="Take"
			player={players.find(({ id }) => id === playerId)}
			onRename={onRename}
			invite={
				<InviteButton
					server={server}
					link={link}
					isAlone={players.length === 1}
					isHost={host !== null}
				/>
			}
			bar={
				host ? (
					<>
						<SettingsButton players={players} settings={settings} host={host} />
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
						<p role="status">{WAITING}</p>
					</>
				)
			}
		/>
	);
};
