import { balance } from "./balance";
import { isProtected, middleOf, withBuildings } from "./buildings";
import {
	type Fighter,
	aimPoint,
	groundBelow,
	isBuilding,
	isEnemy,
	isInBase,
	radians,
} from "./combat";
import {
	type FlowField,
	type Move,
	STAND,
	canWalk,
	createWayFinder,
	moveTo,
} from "./flowField";
import { nextRandom } from "./random";
import { type Route, createRoute } from "./route";
import { maxHealth, nextPrice } from "./gear";
import { type MatchMap, attackSteps } from "./simulation";
import type {
	AbilityKey,
	GearSlot,
	HeroClass,
	HeroInput,
	HeroState,
	MatchState,
	Team,
} from "./state";
import { STEPS_PER_SECOND } from "./time";
import { type Point, distanceToWall } from "./tileGrid";

export type Difficulty = keyof typeof balance.bot.levels;

export type Bots = {
	/**
	 * What a bot does with a Hero in the next step. `seat` is the Hero's id.
	 *
	 * It remembers nothing, so it can take over any Hero at any moment, and the
	 * same state and random numbers always give the same input. It goes only by
	 * what a player sees too: never by an enemy's cooldowns, for example.
	 */
	chooseInput: (
		state: MatchState,
		seat: number,
		difficulty: Difficulty,
		rng: () => number,
	) => HeroInput;
};

/**
 * Where each class walks with its wave: how far ahead of the first minion, and
 * how far to one side of the lane's line. Seen from Blue, that is to the right.
 */
const FORMATION: Record<HeroClass, { ahead: number; side: number }> = {
	knight: { ahead: 20, side: 0 },
	archer: { ahead: -50, side: -48 },
	mage: { ahead: -30, side: 48 },
};
/** Without minions, a team waits this far in front of its Tower or Core. */
const GUARD_POST = 60;
/**
 * A bot that stands lets its wave get this far ahead before it follows. Minions
 * are slower, so it would otherwise stop and go in every other step.
 */
const FALLS_BEHIND = 56;
/**
 * Closer to the lane's line than this, a bot has arrived on the lane. It is more
 * than a formation is wide, or bots would go back and forth at its edge.
 */
const ON_LANE = 80;
/** The side paths are further from the lane's line than this. */
const BESIDE_LANE = 200;
/** How far outside the range of a Tower a bot stays. */
const TOWER_MARGIN = 12;
/** The way through the range of a Tower counts as this many times as long. */
const TOWER_DETOUR = 4;
/**
 * The parts of its range up to which a Hero walks towards an enemy, and from
 * which it sets off again. A Knight stays close as the enemy moves.
 */
const CLOSES_IN: Record<HeroClass, { to: number; from: number }> = {
	knight: { to: 0.65, from: 0.8 },
	archer: { to: 0.72, from: 0.87 },
	mage: { to: 0.72, from: 0.87 },
};
/**
 * An enemy Hero who comes this close makes an Archer or Mage back off, up to a
 * larger distance, so that it doesn't stop and go in every other step.
 */
const BACKS_OFF = { from: 0.35, to: 0.45 };
/** This many enemies make an ability worthwhile without a Hero among them. */
const CROWD = 3;
/** A Hero this close is about to hit. */
const DANGER = 160;

const LONGEST_CHASE =
	balance.bot.chase +
	Math.max(balance.knight.range, balance.archer.range, balance.mage.range);

const angleTo = (from: Point, to: Point) =>
	Math.atan2(to.y - from.y, to.x - from.x);
const distanceTo = (from: Point, to: Point) =>
	Math.hypot(to.x - from.x, to.y - from.y);
/** The size of the angle between two directions, up to half a turn. */
const turnBetween = (one: number, other: number) =>
	Math.abs(Math.atan2(Math.sin(one - other), Math.cos(one - other)));

const isOnLane = (route: Route, place: Point) =>
	route.nearest(place).distance <= ON_LANE;

const isHero = (fighter: Fighter): fighter is HeroState =>
	"heroClass" in fighter;

/** How far an attack of each class reaches. */
const rangeOf = (heroClass: HeroClass) => balance[heroClass].range;
/** How close each class wants to be to an enemy. */
const stopsAt = (heroClass: HeroClass) =>
	rangeOf(heroClass) * CLOSES_IN[heroClass].to;

/**
 * Which way a Hero takes on this trip. It is a throw of the dice that stays the
 * same until the Hero fights again. The first trip is always with the wave.
 */
const sidePathOf = ({ id, deaths, damage }: HeroState): Side | null => {
	if (damage === 0) return null;
	const dice = { random: (id + 1) * 7919 + deaths * 104729 + Math.round(damage) };
	if (nextRandom(dice) >= balance.bot.sidePathChance) return null;
	return nextRandom(dice) < 0.5 ? "north" : "south";
};

/** Of the lane. */
type Side = "north" | "south";

/** An enemy to attack. */
type Prey = {
	fighter: Fighter;
	/** Where to aim at it. */
	place: Point;
	distance: number;
	/** Whether it can be hit from here. */
	inRange: boolean;
	/** How to get closer to it. */
	move: Move;
};

/** Everything that bots know about a map. They need one with a lane. */
export const createBots = ({
	grid: ground,
	teams,
	lane,
	buildings: places,
}: MatchMap): Bots => {
	const grid = withBuildings(ground, places);
	const finder = createWayFinder(grid, LONGEST_CHASE);

	const waysOf = (team: Team, towerStands: boolean) => {
		const enemyTower = places?.[team === "blue" ? "red" : "blue"].tower;
		const middle = enemyTower && middleOf({ ground: enemyTower });
		const isDangerous = (place: Point) =>
			towerStands &&
			middle !== undefined &&
			// A little more, so that a way along the edge doesn't cut into it.
			distanceTo(place, middle) < balance.tower.range + 2 * TOWER_MARGIN;
		const costAt = (place: Point) => (isDangerous(place) ? TOWER_DETOUR : 1);
		const route = createRoute(team === "blue" ? lane : [...lane].reverse());
		const end = lane.at(team === "blue" ? -1 : 0) ?? { x: 0, y: 0 };
		const half = route.nearest(end).along / 2;
		/** Out of a standing Tower's range, and on this team's side of it. */
		const isBeforeTower = (place: Point) =>
			!towerStands ||
			middle === undefined ||
			(!isDangerous(place) &&
				route.nearest(place).along < route.nearest(middle).along);
		const { base, spawns } = teams[team];
		const sideWay = (side: Side): FlowField =>
			finder.waysTo({
				// Out of its own base and beside the lane, to where it comes back to
				// the lane on the enemy's half.
				isOpen: (place) => {
					if (isInBase(place, base)) return true;
					const { point, distance } = route.nearest(place);
					const isNorth = place.y < point.y;
					return distance >= BESIDE_LANE && isNorth === (side === "north");
				},
				isGoal: (place) => {
					const { distance, along } = route.nearest(place);
					return (
						along >= half - grid.tileSize &&
						distance < BESIDE_LANE + grid.tileSize &&
						isBeforeTower(place) &&
						!isInBase(place, base)
					);
				},
				costAt,
			});
		return {
			home: finder.waysTo({
				isGoal: (place) =>
					spawns.some((spawn) => distanceTo(place, spawn) < grid.tileSize),
				costAt,
			}),
			lane: finder.waysTo({
				isGoal: (place) =>
					route.nearest(place).distance < ON_LANE && isBeforeTower(place),
				costAt,
			}),
			north: sideWay("north"),
			south: sideWay("south"),
		};
	};
	const mapOf = (team: Team) => ({
		route: createRoute(team === "blue" ? lane : [...lane].reverse()),
		/** While the enemy Tower stands, and after that. */
		ways: { standing: waysOf(team, true), fallen: waysOf(team, false) },
	});
	const maps = { blue: mapOf("blue"), red: mapOf("red") };

	/** Whether a shot would get to an enemy, or at least to someone before it. */
	const canHit = (from: Point, fighter: Fighter) => {
		const place = aimPoint(fighter, from);
		const distance = distanceTo(from, place);
		// Buildings are walls too, and the place to aim at is inside them.
		const inside = isBuilding(fighter) ? balance.building.depth * 1.5 : 0;
		return (
			distanceToWall(grid, groundBelow(from), angleTo(from, place), distance) >=
			distance - inside
		);
	};

	/** The enemy Tower, and whether it is safe to be near it. */
	const watchTower = (me: HeroState, state: MatchState) => {
		const tower = state.buildings.find(
			(building) => building.kind === "tower" && isEnemy(building, me.team),
		);
		if (!tower) return null;
		const middle = middleOf(tower);
		const { range } = balance.tower;
		const isNear = (place: Point) =>
			distanceTo(place, middle) < range + TOWER_MARGIN;
		const cover = state.minions
			.filter(
				(minion) =>
					minion.team === me.team && distanceTo(minion, middle) <= range,
			)
			.reduce((sum, { health }) => sum + health, 0);
		const { enter, stay } = balance.bot.towerCover;
		const isAttacked = tower.target?.id === me.id;
		return {
			middle,
			isNear,
			isAttacked,
			isSafe: !isAttacked && cover >= (isNear(me) ? stay : enter),
		};
	};
	type TowerWatch = ReturnType<typeof watchTower>;

	/** Whether a Hero has to pass the enemy Tower to get back to its team. */
	const isBehind = (me: HeroState, { middle }: { middle: Point }) => {
		const { route } = maps[me.team];
		return route.nearest(me).along > route.nearest(middle).along;
	};

	/** Where a team's Heroes gather, as a distance along its lane. */
	const findFront = (me: HeroState, state: MatchState, route: Route) => {
		const isOwn = ({ team }: { team: Team }) => team === me.team;
		const tower = state.buildings.find(
			(building) => building.kind === "tower" && isOwn(building),
		);
		const post =
			tower && tower.health > 0 ? route.nearest(middleOf(tower)).along : 0;
		return Math.max(
			post + GUARD_POST,
			...state.minions
				.filter(isOwn)
				.map(
					(minion) =>
						route.nearest(minion).along + FORMATION[me.heroClass].ahead,
				),
		);
	};

	/**
	 * How much a bot would like to attack an enemy: first the Core, then Heroes,
	 * the weakest one before the others, then the Tower, then minions.
	 */
	const scoreOf = (
		me: HeroState,
		fighter: Fighter,
		distance: number,
		tower: TowerWatch,
	) => {
		const closeness = 1 - distance / 1000;
		if (isHero(fighter)) {
			// The Tower would turn on whoever hits a Hero next to it.
			if (tower?.isNear(me) && tower.isNear(fighter)) return closeness;
			const lost = 1 - fighter.health / maxHealth(fighter);
			return 4 + 2 * lost + closeness;
		}
		if (isBuilding(fighter)) return fighter.kind === "core" ? 8 : 3;
		return 1 + closeness;
	};

	/** The ways to an enemy. Those to a building end where a Hero can hit it. */
	const waysToBuilding = new Map<string, FlowField>();
	const waysTo = (fighter: Fighter, heroClass: HeroClass) => {
		if (!isBuilding(fighter)) return finder.waysToPlace(fighter);
		// Not by its id, which can differ from match to match.
		const key = `${fighter.team} ${fighter.kind} ${heroClass}`;
		const known = waysToBuilding.get(key);
		if (known) return known;
		const ways = finder.waysTo({
			isGoal: (place) =>
				distanceTo(place, aimPoint(fighter, place)) <= stopsAt(heroClass),
		});
		waysToBuilding.set(key, ways);
		return ways;
	};

	/**
	 * How to walk up to an enemy, or nothing if the way is longer than `longest`.
	 * It is always the shortest way, so a bot who begins to follow it goes on.
	 */
	const approach = (
		me: HeroState,
		fighter: Fighter,
		longest: number,
	): Move | null => {
		const { route } = maps[me.team];
		// Nothing is in the way on the lane itself.
		if (
			!isBuilding(fighter) &&
			isOnLane(route, me) &&
			isOnLane(route, fighter)
		) {
			return moveTo(grid, me, fighter);
		}
		const ways = waysTo(fighter, me.heroClass);
		if (!ways || ways.distanceFrom(me) > longest) return null;
		return ways.moveFrom(me) ?? STAND;
	};

	/** The best enemy to attack from here, or else the best one to walk up to. */
	const choosePrey = (
		me: HeroState,
		state: MatchState,
		tower: TowerWatch,
		front: number,
	): Prey | undefined => {
		const { route } = maps[me.team];
		const range = rangeOf(me.heroClass);
		const longest = range + balance.bot.chase;
		// It doesn't depend on where the bot is, or it might turn back halfway.
		const furthest = front + balance.bot.chase;
		const open = state.buildings.filter(
			(building) => !isProtected(building, state.buildings),
		);
		const enemies = [...state.heroes, ...state.minions, ...open]
			.filter((fighter) => isEnemy(fighter, me.team))
			.filter(
				(fighter) =>
					tower?.isSafe || !isBuilding(fighter) || fighter.kind !== "tower",
			)
			.map((fighter) => {
				const place = aimPoint(fighter, me);
				const distance = distanceTo(me, place);
				const score = scoreOf(me, fighter, distance, tower);
				return { fighter, place, distance, score };
			})
			.filter(({ distance }) => distance <= longest)
			.sort((one, other) => other.score - one.score);

		const target = enemies.find(
			({ fighter, distance }) =>
				// A little less, because the enemy may walk away.
				distance <= range * 0.97 && canHit(me, fighter),
		);
		if (target) {
			const { to, from } = CLOSES_IN[me.heroClass];
			const isClose = target.distance <= range * (me.moving ? to : from);
			const move = isClose ? null : approach(me, target.fighter, longest);
			return { ...target, inRange: true, move: move ?? STAND };
		}
		for (const enemy of enemies) {
			const { fighter, place } = enemy;
			if (tower && !tower.isSafe && tower.isNear(place)) continue;
			if (route.nearest(place).along > furthest) continue;
			const move = approach(me, fighter, longest);
			if (move) return { ...enemy, inRange: false, move };
		}
		return undefined;
	};

	/**
	 * Straight away from an enemy. Without room for that, it goes home, or stands
	 * and fights if that would lead back towards the enemy.
	 */
	const backOff = (me: HeroState, enemy: Point, home: FlowField): Move => {
		const distance = Math.max(distanceTo(me, enemy), 1);
		const away = {
			x: me.x + ((me.x - enemy.x) / distance) * 64,
			y: me.y + ((me.y - enemy.y) / distance) * 64,
		};
		if (canWalk(grid, me, away)) return moveTo(grid, me, away);
		const move = home.moveFrom(me) ?? STAND;
		const leadsAway =
			move.moveX * (me.x - enemy.x) + move.moveY * (me.y - enemy.y) >= 0;
		return leadsAway ? move : STAND;
	};

	/** Along the lane with the wave, or on the way there. */
	const followWave = (
		me: HeroState,
		front: number,
		ways: ReturnType<typeof waysOf>,
		tower: TowerWatch,
	): Move => {
		const { route } = maps[me.team];
		// These ways avoid the range of the Tower on their own, if they can.
		const side = sidePathOf(me);
		const toWalk =
			(side && ways[side].moveFrom(me)) ||
			(!isOnLane(route, me) && ways.lane.moveFrom(me));
		if (toWalk) return toWalk;
		const { side: offset } = FORMATION[me.heroClass];
		// Red walks the other way, so its right is Blue's left.
		const place = route.pointAt(front, me.team === "blue" ? offset : -offset);
		if (!me.moving && distanceTo(me, place) < FALLS_BEHIND) return STAND;
		return keepOut(me, moveTo(grid, me, place), tower);
	};

	/** The same move, unless it leads into the range of a Tower. */
	const keepOut = (me: HeroState, move: Move, tower: TowerWatch): Move => {
		if (!tower || tower.isSafe) return move;
		const isFine = ({ moveX, moveY }: Move) => {
			const next = { x: me.x + moveX * 6, y: me.y + moveY * 6 };
			return !tower.isNear(next);
		};
		const { moveX, moveY } = move;
		const options = [move, { moveX, moveY: 0 }, { moveX: 0, moveY }] as const;
		return options.find(isFine) ?? STAND;
	};

	return {
		chooseInput: (state, seat, difficulty, rng) => {
			const level = balance.bot.levels[difficulty];
			// Always as many, so that one bot's luck doesn't depend on what the
			// others do.
			const [attackLuck, abilityLuck, aimLuck] = [rng(), rng(), rng() + rng() - 1];
			const passes = (luck: number, delay: number) =>
				luck < 1 / Math.max(delay * STEPS_PER_SECOND, 1);

			const me = state.heroes.find(({ id }) => id === seat);
			const buttons = { attack: false, q: false, e: false };
			if (!me || me.death) return { ...STAND, aim: me?.aim ?? 0, buttons };

			const tower = watchTower(me, state);
			const { route, ways: allWays } = maps[me.team];
			const ways = allWays[tower ? "standing" : "fallen"];
			const front = findFront(me, state, route);
			const prey = choosePrey(me, state, tower, front);

			const enemies = state.heroes
				.filter((hero) => isEnemy(hero, me.team))
				.map((hero) => ({ hero, distance: distanceTo(me, hero) }))
				.sort((one, other) => one.distance - other.distance);
			const closest = enemies[0];

			const health = me.health / maxHealth(me);
			const inBase = isInBase(me, teams[me.team].base);
			const { retreatHealth, healedHealth } = balance.bot;
			const isFleeing =
				(!inBase && health < retreatHealth) ||
				(tower !== null &&
					!tower.isSafe &&
					(tower.isNear(me) || isBehind(me, tower)));
			const isHealing = inBase && health < healedHealth;

			let move: Move;
			if (isFleeing || isHealing) {
				move = ways.home.moveFrom(me) ?? STAND;
			} else if (
				me.heroClass !== "knight" &&
				closest &&
				closest.distance <
					rangeOf(me.heroClass) * (me.moving ? BACKS_OFF.to : BACKS_OFF.from) &&
				canHit(me, closest.hero)
			) {
				move = keepOut(me, backOff(me, closest.hero, ways.home), tower);
			} else {
				move = prey
					? keepOut(me, prey.move, tower)
					: followWave(me, front, ways, tower);
			}

			const walks = move.moveX !== 0 || move.moveY !== 0;
			const target = !isFleeing && prey?.inRange ? prey : undefined;
			const exactAim =
				prey && !isFleeing
					? angleTo(me, prey.place)
					: walks
						? Math.atan2(move.moveY, move.moveX)
						: me.aim;

			const isReady =
				!me.attack || me.attack.elapsed + 1 >= attackSteps(me.heroClass);
			buttons.attack =
				target !== undefined &&
				isReady &&
				passes(attackLuck, level.reactionTime);

			if (passes(abilityLuck, level.abilityDelay)) {
				const key = chooseAbility(me, state, {
					prey,
					target,
					closest,
					isFleeing,
					walks,
					health,
					isAttackedByTower: tower?.isAttacked ?? false,
					canCharge: (to) =>
						canWalk(grid, me, to) && (!tower || tower.isSafe || !tower.isNear(to)),
				});
				if (key) buttons[key] = true;
			}

			// Only an attack is inaccurate. Otherwise the Hero would tremble.
			const acts = buttons.attack || buttons.q || buttons.e;
			const error = acts ? radians(level.aimError) * aimLuck : 0;
			const buy = inBase ? purchaseOf(me) : undefined;
			return { ...move, aim: exactAim + error, buttons, buy };
		},
	};
};

/** What a bot buys now, or nothing while it saves up for the next purchase. */
const purchaseOf = (me: HeroState): GearSlot | undefined => {
	const owned = { ...me.gear };
	for (const slot of balance.bot.purchases[me.heroClass]) {
		if (owned[slot] > 0) owned[slot]--;
		else return me.gold >= (nextPrice(me, slot) ?? Infinity) ? slot : undefined;
	}
	return undefined;
};

type Situation = {
	/** Whom it aims at, if anyone, and the same if it can hit them from here. */
	prey: Prey | undefined;
	target: Prey | undefined;
	closest: { hero: HeroState; distance: number } | undefined;
	isFleeing: boolean;
	walks: boolean;
	health: number;
	isAttackedByTower: boolean;
	canCharge: (to: Point) => boolean;
};

/** The ability that would help right now, if any. */
const chooseAbility = (
	me: HeroState,
	state: MatchState,
	situation: Situation,
): AbilityKey | null => {
	const { prey, target, closest, isFleeing, walks, health } = situation;
	const isReady = (key: AbilityKey) => me.cooldowns[key] <= 1;
	const enemyDistance = closest?.distance ?? Infinity;
	const targetsHero = target !== undefined && isHero(target.fighter);
	const enemies = [...state.heroes, ...state.minions].filter((fighter) =>
		isEnemy(fighter, me.team),
	);
	const countNear = (place: Point, radius: number) =>
		enemies.filter((enemy) => distanceTo(place, enemy) <= radius).length;
	const inDanger =
		situation.isAttackedByTower || (isFleeing && enemyDistance < 2 * DANGER);

	switch (me.heroClass) {
		case "knight": {
			if (isReady("e")) {
				const isPressed = enemyDistance < DANGER && health < 0.7;
				if (inDanger || isPressed) return "e";
			}
			const { distance } = balance.knight.charge;
			const helps =
				!isFleeing &&
				closest !== undefined &&
				prey?.fighter === closest.hero &&
				enemyDistance > stopsAt("knight") &&
				enemyDistance < distance + balance.hero.body.right &&
				situation.canCharge(closest.hero);
			return helps && isReady("q") ? "q" : null;
		}
		case "archer": {
			if (isReady("e") && walks && (inDanger || enemyDistance < DANGER / 2)) {
				return "e";
			}
			if (!target || !isReady("q")) return null;
			const { place, distance } = target;
			const { arc } = balance.archer.volley;
			const aim = angleTo(me, place);
			const inFan = enemies.filter(
				(enemy) =>
					distanceTo(me, enemy) <= balance.archer.range &&
					turnBetween(angleTo(me, enemy), aim) <= radians(arc / 2),
			).length;
			// From far away, most of the arrows would miss a single Hero.
			const isClose = targetsHero && distance < balance.archer.range * 0.6;
			return isClose || inFan >= CROWD ? "q" : null;
		}
		case "mage": {
			const { frost, fireball } = balance.mage;
			if (isReady("e")) {
				const reached = countNear(me, frost.radius);
				if (enemyDistance <= frost.radius || reached >= CROWD) return "e";
			}
			if (!target || !isReady("q")) return null;
			return targetsHero ||
				isBuilding(target.fighter) ||
				countNear(target.place, fireball.radius) >= CROWD
				? "q"
				: null;
		}
	}
};
