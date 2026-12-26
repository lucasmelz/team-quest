import { gearIconOf } from "../../game/icons";
import { GEAR_SLOTS } from "../../sim/gear";
import { TEAMS } from "../../sim/seats";
import type { Gear, HeroClass, Team } from "../../sim/state";
import { HeroPicture } from "../HeroPicture";
import type { HeroRows } from "../Results";
import { classNames, gearNames, teamNames } from "../names";
import "./results.css";

const TIERS = [1, 2, 3] as const;

type GearPicturesProps = { heroClass: HeroClass; gear: Gear };

/** What a Hero wore at the end, with a mark for each tier that they bought. */
const GearPictures = ({ heroClass, gear }: GearPicturesProps) => (
	<div>
		{GEAR_SLOTS.map((slot) => (
			<span
				key={slot}
				role="img"
				aria-label={`${gearNames[slot]} tier ${gear[slot]}`}
			>
				<img src={`assets/${gearIconOf(heroClass, slot, gear)}.png`} alt="" />
				{TIERS.map((tier) => (
					<i key={tier} data-bought={tier <= gear[slot] || undefined} />
				))}
			</span>
		))}
	</div>
);

type TeamTableProps = HeroRows & { team: Team };

const TeamTable = ({ team, heroes, playerId, names }: TeamTableProps) => (
	<table className="framed" data-team={team}>
		<thead>
			<tr>
				<th scope="col">{teamNames[team]} team</th>
				<th scope="col">Kills</th>
				<th scope="col">Deaths</th>
				<th scope="col">Damage</th>
				<th scope="col">Gear</th>
			</tr>
		</thead>
		<tbody>
			{heroes
				.filter((hero) => hero.team === team)
				.map(({ id, heroClass, gear, kills, deaths, damage }) => (
					<tr key={id} data-own={id === playerId || undefined}>
						<th scope="row">
							<HeroPicture team={team} heroClass={heroClass} gear={gear} />
							<span className="hero-class">{classNames[heroClass]}</span>{" "}
							<span className="player">
								{id === playerId ? "You" : names?.[id]}
							</span>
						</th>
						<td>{kills}</td>
						<td>{deaths}</td>
						<td>{Math.round(damage).toLocaleString("en")}</td>
						<td>
							<GearPictures heroClass={heroClass} gear={gear} />
						</td>
					</tr>
				))}
		</tbody>
	</table>
);

/** How each Hero did, with a table for each team, side by side. */
export const ResultTables = (rows: HeroRows) => (
	<div className="result-tables">
		{TEAMS.map((team) => (
			<TeamTable key={team} team={team} {...rows} />
		))}
	</div>
);
