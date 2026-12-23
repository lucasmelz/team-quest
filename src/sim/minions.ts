import { balance } from "./balance";
import {
	type Fighter,
	aimPoint,
	groundBelow,
	isBuilding,
	isEnemy,
} from "./combat";
import { hasEffect, nextEffects, speedFactor } from "./effects";
import { type Route, createRoute } from "./route";
import type { MinionKind, MinionState, Team } from "./state";
import { STEPS_PER_SECOND } from "./time";
import {
	type Point,
	type TileGrid,
	distanceToWall,
	isWayClear,
	moveBox,
} from "./tileGrid";
import { createWayBack } from "./wayBack";

/** How far ahead on the lane a minion looks while it walks. */
const LOOK_AHEAD = 64;

const WAVE_STEPS = Math.round(balance.wave.interval * STEPS_PER_SECOND);

/** How many steps pass between two attacks of a minion. */
export const minionAttackSteps = (kind: MinionKind) =>
	Math.round(balance.minion[kind].attackTime * STEPS_PER_SECOND);

export const minionMaxHealth = ({
	kind,
	strength,
}: Pick<MinionState, "kind" | "strength">) =>
	balance.minion[kind].health * strength;

export const minionDamage = ({
	kind,
	strength,
}: Pick<MinionState, "kind" | "strength">) =>
	balance.minion[kind].damage * strength;

/** Whether a wave comes in the given step. The first step of a match is 1. */
export const isWaveStep = (step: number) => (step - 1) % WAVE_STEPS === 0;

/** How strong the minions are that come in the given step. */
const strengthAt = (step: number) => {
	const { factor, every } = balance.minion.growth;
	return factor ** Math.floor((step - 1) / STEPS_PER_SECOND / every);
};

const angleTo = (from: Point, to: Point) =>
	Math.atan2(to.y - from.y, to.x - from.x);
const distanceTo = (from: Point, to: Point) =>
	Math.hypot(to.x - from.x, to.y - from.y);

/** How the minions of one map behave. `lane` runs from Blue's Core to Red's. */
export const createMinionRules = (grid: TileGrid, lane: readonly Point[]) => {
	const routes: Record<Team, Route> = {
		blue: createRoute(lane),
		red: createRoute([...lane].reverse()),
	};
	const wayBack = createWayBack(grid, routes.blue);
	const { minion: rules, wave } = balance;

	// Buildings are walls too, so the way to one is clear if nothing else is in
	// it. `to` is where to aim at the fighter.
	const canSee = (from: Point, to: Point, fighter: Fighter) => {
		const distance = distanceTo(from, to);
		// At a corner of the building, the line is longest inside it.
		const inside = isBuilding(fighter) ? balance.building.depth * 1.5 : 0;
		const ground = groundBelow(from);
		return (
			distanceToWall(grid, ground, angleTo(from, to), distance) >=
			distance - inside
		);
	};
	const canReach = (from: Point, to: Point, fighter: Fighter) => {
		if (routes.blue.nearest(to).distance > rules.leash) return false;
		if (!isBuilding(fighter)) return isWayClear(grid, from, to, rules.body);
		const distance = distanceTo(from, to);
		// Every minion can attack from here, just outside the building.
		const part = Math.max(1 - rules.melee.range / distance, 0);
		const outside = {
			x: from.x + (to.x - from.x) * part,
			y: from.y + (to.y - from.y) * part,
		};
		return isWayClear(grid, from, outside, rules.body);
	};

	/** The nearest enemy that a minion can attack from here or run up to. */
	const chooseTarget = (minion: MinionState, fighters: readonly Fighter[]) => {
		const { range } = rules[minion.kind];
		let target: { fighter: Fighter; place: Point; inRange: boolean } | undefined;
		let nearest: number = rules.sight;
		for (const fighter of fighters) {
			if (!isEnemy(fighter, minion.team)) continue;
			const place = aimPoint(fighter, minion);
			const distance = distanceTo(minion, place);
			if (distance > nearest || (target && distance === nearest)) continue;
			const inRange = distance <= range && canSee(minion, place, fighter);
			if (!inRange && !canReach(minion, place, fighter)) continue;
			target = { fighter, place, inRange };
			nearest = distance;
		}
		return target;
	};

	/** Where to walk without an enemy around: along the lane, or back to it. */
	const placeToGo = (minion: MinionState): Point => {
		const route = routes[minion.team];
		const { point, distance, along } = route.nearest(minion);
		if (distance <= rules.laneWidth) {
			return route.pointAt(along + LOOK_AHEAD, minion.laneOffset);
		}
		if (isWayClear(grid, minion, point, rules.body)) return point;
		return wayBack(minion) ?? minion;
	};

	const walkTo = (
		minion: MinionState,
		place: Point,
		speed: number,
	): MinionState => {
		const distance = distanceTo(minion, place);
		const stride = Math.min(speed / STEPS_PER_SECOND, distance);
		// So close that it has arrived, give or take the rounding.
		if (stride < 0.01) return { ...minion, moving: false };
		const aim = angleTo(minion, place);
		const move = { x: Math.cos(aim) * stride, y: Math.sin(aim) * stride };
		const there = { x: minion.x + move.x, y: minion.y + move.y };
		// `moveBox` goes sideways first, which can catch on a corner that the
		// straight way misses.
		const { x, y } = isWayClear(grid, minion, there, rules.body)
			? there
			: moveBox(grid, minion, rules.body, move);
		return { ...minion, x, y, aim, moving: true };
	};

	return {
		/**
		 * The new minions of both teams for a wave, as many as the limit leaves
		 * room for. `random` moves each one a little, the same way for both teams,
		 * so that minions of different waves don't walk in one line.
		 */
		wave: (
			step: number,
			minions: readonly MinionState[],
			firstId: number,
			random: () => number,
		): MinionState[] => {
			const strength = strengthAt(step);
			const places = (["melee", "ranged"] as const).flatMap((kind) =>
				Array.from({ length: wave[kind] }, (_, index) => ({
					kind,
					// The melee minions walk side by side, in front of the others.
					along: kind === "melee" ? wave.spacing : 0,
					side:
						(index - (wave[kind] - 1) / 2 + (random() - 0.5) / 2) *
						wave.spacing,
				})),
			);
			let id = firstId;
			return (["blue", "red"] as const).flatMap((team) => {
				const alive = minions.filter((minion) => minion.team === team).length;
				return places
					.slice(0, Math.max(wave.limit - alive, 0))
					.map(({ kind, along, side }): MinionState => {
						// Red walks the other way, so its right is Blue's left.
						const laneOffset = team === "blue" ? side : -side;
						const place = routes[team].pointAt(along, laneOffset);
						const ahead = routes[team].pointAt(along + 1, laneOffset);
						return {
							id: id++,
							team,
							kind,
							...place,
							moving: false,
							aim: angleTo(place, ahead),
							laneOffset,
							strength,
							health: minionMaxHealth({ kind, strength }),
							cooldown: 0,
							effects: [],
						};
					});
			});
		},

		/**
		 * What a minion does in one step. It attacks `target`, if any, right away.
		 * `fighters` is everyone it may attack or not, as they were before the
		 * step.
		 */
		act: (
			minion: MinionState,
			fighters: readonly Fighter[],
		): { minion: MinionState; target: Fighter | null } => {
			const cooldown = Math.max(minion.cooldown - 1, 0);
			const next = { ...minion, cooldown, effects: nextEffects(minion) };
			if (hasEffect(minion, "stun")) {
				return { minion: { ...next, moving: false }, target: null };
			}
			const target = chooseTarget(minion, fighters);
			if (!target?.inRange) {
				const place = target?.place ?? placeToGo(minion);
				const speed = rules.speed * speedFactor(minion);
				return { minion: walkTo(next, place, speed), target: null };
			}
			const aim = angleTo(minion, target.place);
			const standing = { ...next, aim, moving: false };
			if (cooldown > 0) return { minion: standing, target: null };
			return {
				minion: { ...standing, cooldown: minionAttackSteps(minion.kind) },
				target: target.fighter,
			};
		},
	};
};
