# Team Quest

**Play it at <https://lucasmelz.github.io/team-quest/>.**

A browser game for two teams of up to three: a small, simple take on Dota 2 and League of Legends. Play alone or with up to five friends, and bots fill the empty places. The plan is in the [v1 spec](https://github.com/lucasmelz/team-quest/issues/1).

It is an early prototype. **Play** opens a Room, where you set up the match:

- **Friends:** send them the Room's link, or start alone. The Room lives in the browser of whoever opened it, the Host. They can refresh the page or lose the connection for up to 30 seconds, and everyone waits for them. If they leave, or are gone for longer, the Room ends for everyone.
- **Teams and classes:** everyone picks a free Seat, a Knight, an Archer or a Mage for Blue or Red. You can all sit on the same team.
- **Team size:** the Host picks 1v1, 2v2 or 3v3. Bots fill both teams up to it, on Easy, Medium or Difficult, and start on Medium. In 1v1 and 2v2, the Host can swap a bot's class for one that is left out.
- **Your name:** type it once, and your browser remembers it.

Friends can also come in during a match, and take over a Hero that a bot is playing. The Host can start at any time, and can remove someone, whose browser then can't come back to that Room. After a match, everyone returns to the same lobby and can swap Seats and play again.

Both teams send waves of minions down the lane, slimes and eyeballs, which fight each other and any enemy Hero in reach. If you die, you respawn in your base, the paved area on your side, where you also recover health.

You win by destroying the enemy Core, which nothing can hurt until its Tower has fallen. The Tower attacks your minions first, so let them go ahead, and it turns on you if you hit an enemy Hero near it. At 12:00 the match ends, and the healthier Core wins, then the healthier Tower, then the team with the higher score. The score is at the top of the screen: a team gets a point whenever an enemy Hero dies, whatever killed them.

- **Move:** WASD or the arrow keys
- **Aim:** the mouse. Four golden corners show where it is
- **Attack:** click, or Space. Hold it to keep attacking
- **Abilities:** Q and E. Each has a cooldown, shown on its icon at the bottom left. A golden frame means that it is ready
- **Gear:** 1, 2 and 3 buy a better weapon, armour or boots while you are in your base. The boxes at the bottom show what you wear, and get a golden frame when you can buy the next one
- **Sound:** M, or the **Mute** button, turns it off and on. Your browser remembers it
- **Pause:** Esc, while you are alone in the Room. It ends when someone comes in

On a phone, the button at the top right opens a menu with **Mute**, **Pause** and **Leave**. The match goes on behind it. While you are in your base, three buttons at the bottom buy gear.

| | Q | E |
|---|---|---|
| **Knight** | **Charge** at the cursor. It hurts minions on the way, and stops at the first enemy Hero, who is hurt and stunned | **Guard:** take less damage for a while |
| **Archer** | **Volley:** five arrows in a fan | **Roll** where you walk, or at the cursor if you stand still |
| **Mage** | **Fireball:** explodes where it ends and hurts everyone near | **Frost:** hurts and slows the enemies around you |

A Hero with stars over the head is stunned and can't do anything. Ice at the feet means slowed, and a golden bubble means Guard.

You earn **gold** all the time, and more for enemy minions that die near you, for killing Heroes or helping with it, and when the enemy Tower falls. Each slot has three upgrades, for 250, 500 and 900 gold. A better weapon does more damage, armour gives more health, and boots make you faster. Everyone sees what you wear, and every match starts from nothing.

Heroes that a bot plays say so above their health bar. A bot also takes over when someone drops out, and covers for anyone who presses nothing for 30 seconds, until they do. If you drop out, open the link again in the same browser to get your Hero back, with everything it has. It is kept for you for a minute, and after that someone new may take it.

## Development

You need Node 24 or newer.

```bash
npm ci
npm run dev         # start the dev server
npm run typecheck
npm test            # npm run test:watch reruns on changes
npm run build       # build the site into dist/
npm run check:dist  # check that the build works from a sub-path
npm run sounds      # make the sound files again
npm run balance     # play many matches between bots, and report how balanced they were
```

Every pull request runs the type check, the tests, the build and its check in CI. Every push to `main` runs them too, then deploys to GitHub Pages if they all pass. To deploy `main` again by hand, run the CI workflow from the Actions tab.

- `src/app/`: the screens around the game, in React. Each has a hash URL: `#/` is the start menu, `#/room/:id` is a Room, and `#/credits` says who made the art and the sounds. The dev server also has `#/practice`, a match against bots without a Room, where you can change your class while you play. `#/practice?time=11:50` starts it at 11:50, to try out the end without the wait, and `#/practice?gold=5000` gives you gold to try out gear. `#/practice?class=mage` picks your class, also on a phone, where the panel for it is missing.
- `src/app/phone/`: what phones have of their own. `screen.ts` is the one place that says whether this is a phone, whether it is upright and how much room it has. While it is upright, `PhoneFrame.tsx` covers everything with "Turn your phone", and the Room and the match go on beneath. `MatchOverlay.tsx` holds the controls and the HUD over a match. The controls tell `src/game/input/TouchInput.ts` about every touch, which takes the place of `DeviceInput.ts` there and aims by itself (`autoAim.ts`). `src/game/match/AimView.ts` shows on the ground what an ability would reach, with the walls and numbers of the simulation. `src/game/phoneLink.ts` connects the two sides. `MatchHud.tsx` is the HUD. Each part of it watches only what it shows, so React doesn't render for every frame. `GearButtons.tsx` sells gear, and `src/game/input/GearOrders.ts` sees to it that one tap buys one tier, also when the Host's answer is late. `MatchMenu.tsx` and `Message.tsx` are what Esc, M, **Leave** and the messages over a match are on a computer.
- `src/index.css`: how all screens look. The colours, the fonts and the pixel frame (`.framed`) are at the top. Sizes are in `rem`, so that a window from 1800×961 px shows everything 1.5 times as large, and art is only scaled by whole numbers. On a computer, the HUD is drawn by Phaser, with the same colours in `src/game/scenes/hudStyle.ts`. What it says is in `src/game/match/` (`heroTexts.ts`, `gearTexts.ts`, `minimap.ts`), for phones as well.
- `src/sim/`: the rules, in plain TypeScript. `step(state, inputs)` moves a match on by 1/30 s and returns the new state and what happened. State is plain JSON data, and the same seed and inputs always give the same match. It imports nothing from outside its folder, and a test checks that. Every number to tune is in `balance.ts`.
- `src/sim/bots.ts`: how the computer plays a Hero. `chooseInput(state, seat, difficulty, rng)` returns the same kind of input as the keyboard and mouse do, and remembers nothing between steps. `createBotMatches(map).play({ seed, levels })` in `botMatch.ts` plays a whole match between six bots without graphics, in about half a second. Add `seats` for smaller teams.
- `src/sim/seats.ts`: the six Seats, and how bots fill the teams. A Hero has the id of its Seat.
- `src/game/`: what draws the match, in Phaser 3.90. It turns the keyboard and mouse into inputs and draws the state, blended between steps, but holds no rules. It is only downloaded once a game opens. Until the match has drawn its first frame, `src/app/LoadingScreen.tsx` covers it and says how to play, unless that takes less than 200 ms.
- `src/online/`: Rooms. See [Playing online](#playing-online).
- `public/`: art and other files served as they are. Refer to them by relative path (`assets/ui/road.png`), never from the domain root (`/assets/ui/road.png`), so the site works from any folder. Every file needs an entry in a `CREDITS.csv`, see [Art](#art).

`npm run balance` takes about a minute, and is for whoever changes numbers in `balance.ts`. It plays 200 matches on each level and many fights one on one, in up to six threads, and never runs in CI. `-- --matches 400` plays more, `-- --fights 50` too, and `-- --seed 1001` plays others, to check that numbers aren't only good for the seeds they were tuned with. Each report is saved in `balance-reports/`, which git ignores, with its seeds and all the numbers it was played with. `-- --repeat <file>` plays one again with those numbers, and says whether everything went the same way. Bots aren't people, so it finds what is far off, not what is fun.

Tests run in two Vitest projects. `*.test.ts` files belong to `sim` and run in Node, without a DOM. `*.test.tsx` files belong to `ui` and run in happy-dom with Testing Library.

## Playing online

There is no server of ours. The browser of the Host, who opened the Room, runs the match in `src/sim/`, and the Guests connect straight to it with [PeerJS](https://peerjs.com/). PeerJS's public server only introduces them to each other. If two browsers can't reach each other directly, a [relay](#the-relay) passes everything on.

- **Two channels for each Guest.** One carries JSON in order: who is in the Room and in which Seat, the Host's settings, starts, purchases, and what happened in each step, for sounds and effects. The other carries binary messages in any order: 30 inputs a second from the Guest, and 20 states a second from the Host. Each message from a Guest also repeats their last few inputs, so one that is late holds nothing up.
- **The Host decides** who sits where. A Guest only asks for a Seat, so two people who click the same one never both get it. The rules are in `session/seating.ts`. The same goes for gear: a Guest asks, and the Host checks the gold and the place.
- **Bots** run in the Host's browser, and play every Hero without a player. They also play for someone who sends no input for 3 seconds, such as from a hidden tab, or presses nothing for 30.
- **Guests are known** by a random token that each browser keeps, and only the Host gets to see it. With it, a Guest who returns gets their Hero back, and one whom the Host removed can't come in again.
- **Without PeerJS's server**, the Host's lobby opens all the same, and they can play with bots. It has no link then, until the server answers. Only a Host who refreshes a Room with Guests has to wait for it. Open connections don't need it.
- **Someone who can't get in** is told why. A Room that nobody hosts is given up after 15 seconds, a Host who can't be reached after 20, and PeerJS's server after 60. The texts are in `src/app/RoomClosed.tsx`.
- **A Host who is gone** gets the Room back. Their tab saves all of it once a second and when the page goes away (`session/savedRoom.ts`, kept in `sessionStorage`), along with the token that proves to PeerJS that the Room's id is theirs. Guests keep their game open meanwhile, and dial again every few seconds. The match then waits up to 5 seconds for everyone. A Room that has ended is marked as such, so its tab can't open it again.
- **Both sides ping** once a second. After 3 seconds without anything from the Host, a Guest counts them as gone. The Host only thinks that their own connection is lost, and pauses the match, if every Guest and PeerJS's server are gone at once.
- **During a match**, the Host decides who plays which Hero in `session/hostSession.ts`. A newcomer gets a list of the Heroes that are free, and asks for one like for a Seat in the lobby.
- **States** are numbered by their step, so a Guest ignores one that comes after a newer one. They take at most 1,100 bytes, which tests check. The Host skips a Guest whose connection is backed up. The events between them add about 650 bytes a second for each Guest, and 1,500 in a big fight.
- **Drawing** is about 100 ms behind the newest state, to blend between two of them.
- **A Guest's own Hero** doesn't wait for the Host. `session/prediction.ts` moves it at once with `stepHero` from the simulation, abilities and attack animations included. The Host takes one input of a Guest for each step, and every state says which one was the last. The Guest puts the Hero where that state has it and repeats the newer inputs from there. If that leads somewhere else, a small difference is smoothed out and a large one jumps. Damage, stuns, deaths and gold come only from the Host.
- **A Web Worker** keeps the match going at full speed while the Host's tab is hidden. In a hidden tab of Safari it runs in short bursts, which Guests may notice.
- **Versions.** Raise `PROTOCOL_VERSION` in `session/protocol.ts` whenever a message, the state or the rules change. Someone with another version is asked to refresh.

All rates, timeouts and our own servers are in `config.ts`. The sessions in `session/` only know a small transport interface and a clock, so tests run whole Rooms on an in-memory network. The start menu loads neither PeerJS nor Phaser.

To try it on one computer, open a Room and then its link in other tabs. Only the tab that opened the Room is its Host. Keep each one in a window of its own, because a hidden tab sends no input. Tabs of one browser share their token, so a new one that opens the link during a match can take over the Hero of a hidden one. For a second player, use a private window or another browser.

To feel what a long way to the Host is like, add `?delay=150` to the link as a Guest, on the dev server: `#/room/<id>?delay=150&variation=40&outOfOrder=20`. Every message then takes 150 ms longer in each direction, so the ping grows by 300 ms, and up to 40 ms more at random. Of the states and inputs, 20% take so long that newer ones overtake them. Each setting also works alone. Reload the page after changing them.

### The relay

Most browsers can connect directly, with the help of free STUN servers. Some networks don't allow that. Then the connection goes through the free TURN relay of [Metered](https://www.metered.ca/), if it is set up. Without it, or when Metered doesn't answer within 5 seconds, a Room has only direct connections, and a Guest on such a network sees "Couldn't connect".

Two values set it up when the site is built:

| Variable of the GitHub repository | In `.env.local`, for the dev server | What it is |
|---|---|---|
| `METERED_DOMAIN` | `VITE_METERED_DOMAIN` | The domain of the Metered app, such as `example.metered.live` |
| `METERED_API_KEY` | `VITE_METERED_API_KEY` | The API key of **one TURN credential** |

**Both are public.** They end up in the site's JavaScript, where anyone can read them. The key only opens that one credential, so the worst that someone can do is use up the free traffic. To stop that, delete the credential in Metered, make a new one, and deploy again.

- Never use the **secret key** of the Metered account here, or any other secret. Every variable that starts with `VITE_` is published with the site.
- Keep the account on the free plan, without a payment method, so that it can never cost anything.
- The free plan relays 500 MB a month, and counts what comes in and what goes out. A whole match takes very roughly 25 MB for each Guest who needs the relay, so that is about 20 matches with one such Guest. Every app of the account shares it.
- Git ignores `.env.local`.

To try it out, add `?relay=only` to a Room's link as a Guest, on the dev server. The connection then goes through the relay or not at all. Without a relay, that shows what someone sees who can't reach the Host.

## Map

The map is `public/assets/lane-map.json`. Open and edit it in [Tiled](https://www.mapeditor.org/). The game reads the file as it is, both to draw it and for the rules, so there is nothing to export or generate.

- **What you see** is every tile layer except `Collision`, from the bottom up. The minimap takes its colours from `Grass`, `Paths`, `Stone` and `Collision`.
- **`Collision`** is hidden. Any tile on it is a wall, whatever is drawn there, so change it along with the trees.
- **`Bases`, `Spawns`, `Buildings` and `Lane`** hold objects. The name is the team, `blue` or `red`, and the class says what it is: `base`, `spawn`, `tower` or `core`. The one `lane` line runs from the Blue Core to the Red one. Minions walk along it, so keep walls and buildings at least 100 px away from it (`laneWidth` in `balance.ts`). The ground under a `tower` or `core` is a wall in the game, without a tile on `Collision`, and stays one when the building has fallen. A spawn point is the middle of a Hero's sprite, so the feet are 32 px below it.

The right half mirrors the left, with every tile flipped (X in Tiled). `npm test` reads the same file and fails if the halves differ, a side path is closed, a gap is too narrow for a Hero, a minion could get stuck, or walking from base to base takes much more or less than 20 s. Keep tilesets embedded in the map, with their images in `public/assets/` and [their authors](#art) in a `CREDITS.csv`. The game loads the image of every tileset in the map, so remove those that no tile uses.

Everyone sees 960×540 px of the map, scaled to fit the window, with black bars if its shape differs.

## Art

Characters are drawn in layers, one for each piece of gear, and a cape in the colour of their team. `src/game/characters/gear.ts` says what each class wears at each tier. No item is blue or red, because those are the teams' colours. To add one, put its sheets in `public/assets/lpc/<layer>/<item>/`, its name in `gear.ts` and [their authors](#credits) in `public/assets/lpc/CREDITS.csv`. Frames of another size than 64 px go in `animations.ts` next to it. A test checks that every sheet is there and has the right size.

What a character holds has a second image in `weapon-behind/`, for the part that is behind the body.

A robe is cut in two at the belt, with the lower part in `legs/`, so that a Mage can walk while casting.

Minions have one sheet for each team in `public/assets/lpc/minion/`. They are the slime and the eyeball from the LPC Base Assets, with only the colours changed.

Towers and Cores have one image for each team in `public/assets/lpc/building/`, and another one for their ruins. They are put together from the castle tiles of the LPC Base Assets.

The backgrounds of the screens are in `public/assets/ui/`, listed in `src/app/scenery.ts`. Next to them are the icons, listed in `src/game/icons.ts`: 48×48 px for each ability, and 32×32 px for each item that a Hero can wear. An item's icon is cut out of its own sheet, from the first frame that faces down. A new item needs one too, and a test says if it is missing.

The characters and tiles come from the [Liberated Pixel Cup](https://lpc.opengameart.org/) collections. Art that the game doesn't use yet, such as the rest of the LPC Base Assets, is in [`art-library/`](art-library/README.md) and doesn't get into the build.

### Credits

Only files that the game uses belong in `public/`, and each has a row in the `CREDITS.csv` of its folder or of one around it. `#/credits` shows them all. A new `CREDITS.csv` anywhere in `public/assets/` is found without a change to the code. To add a file:

1. Find out who made it, and under which licences. The [LPC generator](https://github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator) has a `CREDITS.csv` with the same columns to copy from. If you can't find out, don't use the file.
2. Add a row: `"filename","notes","authors","licenses","urls"`. The filename is relative to the CSV, and commas separate several authors, licences or links. The notes say where the file comes from and what you changed, which most of the licences ask for.
3. Load it through one of the lists that the game loads from: `gear.ts` and `animations.ts` for characters, the tilesets of the map, `src/game/scenes/matchFiles.ts` for single images of the match, `src/app/scenery.ts` and `src/game/icons.ts` for backgrounds and icons, or `src/game/sound/sounds.ts` for [sounds](#sound).

If a pack has its own credits or licence text that has to stay with it, keep that next to the files, and name it in `urls` too. A licence that is new to the game needs a link in `src/app/credits/credits.ts`. The fonts come from npm packages, with their credits in `src/app/credits/fonts.ts`.

`npm test` fails if a file has no row, a row has no file, or the game doesn't use a file.

## Sound

There is no music. `scripts/soundSynthesis.ts` makes most effects from sine waves and noise, and `npm run sounds` writes them to `public/assets/sounds/`, along with the credits of all sounds. A test checks that the files are the ones it makes. The others are recordings, listed with their credits in `scripts/recordedSounds.ts`, and `npm run sounds` leaves their files alone.

The match plays them from its events, the same for the Host, Guests and practice. `src/game/sound/chooseSounds.ts` decides which ones and how loud: quieter further away from your Hero, and only a few at once, with your own Hero first. `SoundPlayer.ts` plays them through a limiter.

To use a recording for a sound, save it as `public/assets/sounds/<name>.wav`: 16 kHz, mono, 16 bits, a peak of 0.8, silent at both ends, and under 60 kB, which is about 1.8 s. Then take its recipe out of `soundSynthesis.ts`, put its credits in `recordedSounds.ts`, and run `npm run sounds`. A sound can have several files that take turns, such as `hero-hit-01.wav` to `hero-hit-03.wav`: say how many in `takes` in `sounds.ts`. [Credits](#credits) says what they need.

To add one, put its name and volume in `src/game/sound/sounds.ts` and how to make it in `soundSynthesis.ts`, run `npm run sounds`, and say in `chooseSounds.ts` which event it belongs to. If `isSentToGuests` in `session/protocol.ts` leaves that event out, Guests won't hear it. The attack sounds hold back their hit or shot for 0.23 s, to match `hitDelay` in `balance.ts`.
