# Team Quest

**Play it at <https://lucasmelz.github.io/team-quest/>.**

A browser game for two teams of three: a small, simple take on Dota 2 and League of Legends. Play alone or with up to five friends, and bots fill the empty places. The plan is in the [v1 spec](https://github.com/lucasmelz/team-quest/issues/1).

It is an early prototype. For now you play for Blue as the Knight, the Archer or the Mage. Bots play your two teammates and the three Red Heroes, on Easy or Normal. Both teams send waves of minions down the lane, slimes and eyeballs, which fight each other and any enemy Hero in reach. If you die, you respawn in your base, the paved area on the left, where you also recover health.

You win by destroying the Red Core, which nothing can hurt until its Tower has fallen. The Tower attacks your minions first, so let them go ahead, and it turns on you if you hit an enemy Hero near it. At 12:00 the match ends, and the healthier Core wins, then the healthier Tower, then the team with more kills.

- **Move:** WASD or the arrow keys
- **Aim:** the mouse
- **Attack:** click, or Space. Hold it to keep attacking
- **Abilities:** Q and E. Each has a cooldown, shown at the bottom left
- **Bots, class and gear:** the buttons at the top right. Another level or class starts a new match

| | Q | E |
|---|---|---|
| **Knight** | **Charge** at the cursor. It hurts minions on the way, and stops at the first enemy Hero, who is hurt and stunned | **Guard:** take less damage for a while |
| **Archer** | **Volley:** five arrows in a fan | **Roll** where you walk, or at the cursor if you stand still |
| **Mage** | **Fireball:** explodes where it ends and hurts everyone near | **Frost:** hurts and slows the enemies around you |

A Hero with stars over the head is stunned and can't do anything. Ice at the feet means slowed, and a golden bubble means Guard.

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

- `src/app/`: the screens around the game, in React. Each has a hash URL: `#/` is the start menu, and `#/practice` is a whole match with you and five bots. `#/practice?time=11:50` starts matches at 11:50, to try out the end without the wait.
- `src/sim/`: the rules, in plain TypeScript. `step(state, inputs)` moves a match on by 1/30 s and returns the new state and what happened. State is plain JSON data, and the same seed and inputs always give the same match. It imports nothing from outside its folder, and a test checks that. Every number to tune is in `balance.ts`.
- `src/sim/bots.ts`: how the computer plays a Hero. `chooseInput(state, seat, difficulty, rng)` returns the same kind of input as the keyboard and mouse do, and remembers nothing between steps. `createBotMatches(map).play({ seed, levels })` in `botMatch.ts` plays a whole match between six bots without graphics, in about half a second.
- `src/game/`: what draws the match, in Phaser 3.90. It turns the keyboard and mouse into inputs and draws the state, blended between steps, but holds no rules. It is only downloaded once a game opens.
- `public/`: art and other files served as they are. Refer to them by relative path (`assets/logo.png`), never from the domain root (`/assets/logo.png`), so the site works from any folder.

Tests run in two Vitest projects. `*.test.ts` files belong to `sim` and run in Node, without a DOM. `*.test.tsx` files belong to `ui` and run in happy-dom with Testing Library.

## Map

The map is `public/assets/lane-map.json`. Open and edit it in [Tiled](https://www.mapeditor.org/). The game reads the file as it is, both to draw it and for the rules, so there is nothing to export or generate.

- **What you see** is every tile layer except `Collision`, from the bottom up. The minimap takes its colours from `Grass`, `Paths`, `Stone` and `Collision`.
- **`Collision`** is hidden. Any tile on it is a wall, whatever is drawn there, so change it along with the trees.
- **`Bases`, `Spawns`, `Buildings` and `Lane`** hold objects. The name is the team, `blue` or `red`, and the class says what it is: `base`, `spawn`, `tower` or `core`. The one `lane` line runs from the Blue Core to the Red one. Minions walk along it, so keep walls and buildings at least 100 px away from it (`laneWidth` in `balance.ts`). The ground under a `tower` or `core` is a wall in the game, without a tile on `Collision`, and stays one when the building has fallen. A spawn point is the middle of a Hero's sprite, so the feet are 32 px below it.

The right half mirrors the left, with every tile flipped (X in Tiled). `npm test` reads the same file and fails if the halves differ, a side path is closed, a gap is too narrow for a Hero, a minion could get stuck, or walking from base to base takes much more or less than 20 s. Keep tilesets embedded in the map, with their images in `public/assets/`.

Everyone sees 960×540 px of the map, scaled to fit the window, with black bars if its shape differs.

## Art

Characters are drawn in layers, one for each piece of gear, and a cape in the colour of their team. To add an item, put its sheets in `public/assets/lpc/<slot>/<item>/` and its name in `src/game/characters/gear.ts`. Frames of another size than 64 px go in `animations.ts` next to it. A test checks that every sheet is there and has the right size.

A robe is cut in two at the belt, with the lower part in `legs/`, so that a Mage can walk while casting.

Minions have one sheet for each team in `public/assets/lpc/minion/`. They are the slime and the eyeball from `public/assets/LPC Base Assets/`, with only the colours changed.

Towers and Cores have one image for each team in `public/assets/lpc/building/`, and another one for their ruins. They are put together from the castle tiles in `public/assets/LPC Base Assets/`.

The characters and tiles come from the [Liberated Pixel Cup](https://lpc.opengameart.org/) collections.
