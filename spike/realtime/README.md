# Real-time spike (throwaway)

A bare page for [issue #3](https://github.com/lucasmelz/team-quest/issues/3). It never goes into `main`, and the game doesn't use it.

A Host sends numbered binary state 20 times a second to up to five Guests, and each Guest sends a small input 30 times a second, over PeerJS with `reliable: false` and `serialization: "raw"`. A Web Worker timer drives the Host: 30 steps and 20 updates a second. The Host saves one JSON file with everything, the Guests' results included.

## Start it

You need Node 24 or newer. From the repository's root:

```bash
npm ci
cd spike/realtime
npm ci
npm run dev    # http://localhost:5183
```

On another computer, either do the same there, or run `npm run build` and put `dist/` on any static host. Every computer only needs the same Room name.

## Hidden Host tab (Safari and Firefox still to do)

About 8 minutes per state, on one computer. Repeat for each browser and each state: background tab, minimised, fully covered.

1. In the browser under test, open <http://localhost:5183/#seconds=480&label=Safari-minimised>, changing the label. Press **Start as Host** and copy the Room.
2. In Chrome, in its own window, open `http://localhost:5183/#here=5&room=<the Room>` and press **Join as Guest**. This one page plays all five Guests. Keep it in view.
3. When the Host says "Recording", wait a minute, then hide the Host for the rest of the run.
4. Come back once the Guest page says "Done", and press **Save results**.

Check `visibility` in the file: it lists when the tab was really hidden. A covered window only counts if it says `hidden`. If it stays `visible`, that is a result too: the browser doesn't treat a covered window as hidden.

## Other networks

About 2 minutes per run.

1. The Host opens the page, sets how many Guests to wait for, presses **Start as Host** and sends the Room to the others.
2. Each Guest pastes the Room and presses **Join as Guest**.
3. After 60 seconds the Host presses **Save results**.

A Guest that can't reach the Host says so after 30 seconds. That is a result as well: note the two networks.

Run it once with Guests in other homes, and once with a Guest on a phone hotspot. `route` in the file says how each Guest was reached: `host` or `srflx` is direct, `relay` is the relay.

## Metered relay

As above, but first open **Relay** on every computer, type Metered's domain and API key, and tick **Force the relay**. It also works on one computer. The page doesn't save the key or put it in the results. Check that `route` says `relay`.

## Reading the results

- `host.hidden.steps`: the Host's real step rate while hidden. It should be 30 a second.
- `host.hidden.pageTimerForComparison`: the page's own timer, which shows how hard the browser was holding the tab back.
- `timelinePer10s`: steps and updates in every ten seconds, so a slowdown part of the way through shows.
- `guests[].guest.phases`: gaps between updates, late updates and round trips, apart for a visible and a hidden Host. Guests draw 100 ms behind, so `gapsOver100ms` is what a player would notice.
- `upload.transportMbps`: the Host's upload as the browser counts it, without UDP and IP headers.
- `bufferedAmount` and `statesSkippedBackedUp`: whether a Guest's connection got backed up.

`results/` holds the runs made with `measure-chrome.mjs`, which repeats them in the installed Chrome on a Mac.
