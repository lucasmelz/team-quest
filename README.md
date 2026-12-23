# Team Quest

**Play it at <https://lucasmelz.github.io/team-quest/>.**

A browser game for two teams of three: a small, simple take on Dota 2 and League of Legends. Play alone or with up to five friends, and bots fill the empty places. The plan is in the [v1 spec](https://github.com/lucasmelz/team-quest/issues/1).

It is an early prototype. For now you can fight a few simple enemies as the Knight or the Archer. They hit back, so you can die too. You then respawn in your base, the blue area, where you also recover health:

- **Move:** WASD or the arrow keys
- **Aim:** the mouse
- **Attack:** click, or Space. Hold it to keep attacking
- **Class and gear:** the buttons at the top right

## Development

You need Node 24 or newer.

```bash
npm ci
npm run dev         # start the dev server
npm run typecheck
npm test            # npm run test:watch reruns on changes
npm run build       # build the site into dist/
npm run check:dist  # check that the build works from a sub-path
```

Every pull request runs the last four in CI. Every push to `main` runs them too, then deploys to GitHub Pages if they all pass. To deploy `main` again by hand, run the CI workflow from the Actions tab.

- `src/app/`: the screens around the game, in React. Each has a hash URL: `#/` is the start menu, and `#/practice` is a fight against enemies that follow a fixed routine (`src/game/scenes/practiceEnemies.ts`).
- `src/sim/`: the rules, in plain TypeScript. `step(state, inputs)` moves a match on by 1/30 s and returns the new state and what happened. State is plain JSON data, and the same seed and inputs always give the same match. It imports nothing from outside its folder, and a test checks that. Every number to tune is in `balance.ts`.
- `src/game/`: what draws the match, in Phaser 3.90. It turns the keyboard and mouse into inputs and draws the state, blended between steps, but holds no rules. It is only downloaded once a game opens.
- `public/`: art and other files served as they are. Refer to them by relative path (`assets/logo.png`), never from the domain root (`/assets/logo.png`), so the site works from any folder.

Tests run in two Vitest projects. `*.test.ts` files belong to `sim` and run in Node, without a DOM. `*.test.tsx` files belong to `ui` and run in happy-dom with Testing Library.

## Art

Characters are drawn in layers, one for each piece of gear, and a cape in the colour of their team. To add an item, put its sheets in `public/assets/lpc/<slot>/<item>/` and its name in `src/game/characters/gear.ts`. Frames of another size than 64 px go in `animations.ts` next to it. A test checks that every sheet is there and has the right size.

The characters and tiles come from the [Liberated Pixel Cup](https://lpc.opengameart.org/) collections.
