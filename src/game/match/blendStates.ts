import type { HeroState, MatchState } from "../../sim/state";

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
	const mix = (a: number, b: number) => a + (b - a) * blend;
	const byId = <T extends { id: number }>(items: readonly T[], id: number) =>
		items.find((item) => item.id === id);

	const mixAttack = (before: HeroState | undefined, { attack }: HeroState) => {
		if (!attack) return null;
		const elapsed = before?.attack?.elapsed ?? 0;
		// A smaller number means that a new attack began in between.
		const start = elapsed <= attack.elapsed ? elapsed : 0;
		return { ...attack, elapsed: mix(start, attack.elapsed) };
	};

	const mixDash = (before: HeroState | undefined, { dash }: HeroState) =>
		dash && {
			...dash,
			elapsed: mix(before?.dash?.elapsed ?? 0, dash.elapsed),
		};

	return {
		...to,
		step: mix(from.step, to.step),
		heroes: to.heroes.map((hero) => {
			const earlier = byId(from.heroes, hero.id);
			const before = earlier?.death && !hero.death ? undefined : earlier;
			return {
				...hero,
				x: mix(before?.x ?? hero.x, hero.x),
				y: mix(before?.y ?? hero.y, hero.y),
				attack: mixAttack(before, hero),
				dash: mixDash(before, hero),
			};
		}),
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
