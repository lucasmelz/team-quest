import type { HeroState, MatchState } from "../../sim/state";

const mixer = (blend: number) => (a: number, b: number) => a + (b - a) * blend;

/** One Hero between two states. See `blendStates`. */
export const blendHero = (
	from: HeroState | undefined,
	hero: HeroState,
	blend: number,
): HeroState => {
	const mix = mixer(blend);
	const before = from?.death && !hero.death ? undefined : from;
	const { attack, dash } = hero;
	const attackBefore = before?.attack?.elapsed ?? 0;
	return {
		...hero,
		x: mix(before?.x ?? hero.x, hero.x),
		y: mix(before?.y ?? hero.y, hero.y),
		attack: attack && {
			...attack,
			// A smaller number means that a new attack began in between.
			elapsed: mix(
				attackBefore <= attack.elapsed ? attackBefore : 0,
				attack.elapsed,
			),
		},
		dash: dash && {
			...dash,
			elapsed: mix(before?.dash?.elapsed ?? 0, dash.elapsed),
		},
	};
};

/**
 * The state at a moment between two others, for drawing only: `blend` is 0 at
 * the first and 1 at the second. Anything new, or back from the dead, is drawn
 * where it appears.
 */
export const blendStates = (
	from: MatchState,
	to: MatchState,
	blend: number,
): MatchState => {
	const mix = mixer(blend);
	const byId = <T extends { id: number }>(items: readonly T[], id: number) =>
		items.find((item) => item.id === id);

	return {
		...to,
		step: mix(from.step, to.step),
		heroes: to.heroes.map((hero) =>
			blendHero(byId(from.heroes, hero.id), hero, blend),
		),
		minions: to.minions.map((minion) => {
			const before = byId(from.minions, minion.id) ?? minion;
			// A larger number means that it attacked in between.
			const cooldown = Math.max(before.cooldown, minion.cooldown);
			return {
				...minion,
				x: mix(before.x, minion.x),
				y: mix(before.y, minion.y),
				cooldown: mix(cooldown, minion.cooldown),
			};
		}),
		shots: to.shots.map((shot) => {
			const before = byId(from.shots, shot.id) ?? shot;
			return { ...shot, x: mix(before.x, shot.x), y: mix(before.y, shot.y) };
		}),
	};
};
