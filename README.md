# Milk the Cow

A 3D game about milking cows, played in the browser. Fill the churn before the milk truck reaches the gate.

## Play

```bash
npm start
```

Then open http://localhost:8080. There is nothing to install or build; any static host will serve it.

| | Keyboard | Mouse or touch |
|---|---|---|
| Squeeze with the left or right hand | ← → (or A D, F J) | Hold either side of the screen |
| Pull the pail away from a kick | ↓ or Space | The pail button |
| Shoo a fly, squirt the cat | ↑ | Click or tap it |
| Send a nearly dry cow off early | Enter | The button that appears |
| Pause, mute | Esc, M | Top right |

## How it works

A teat empties while you squeeze and refills while you don't, so two hands taking turns beats mashing.
Each cow refills at her own pace, and a contented cow gives more. A week is seven mornings, then the county fair.

- `src/herd.js` holds the cows, days and shop. Change numbers here to retune the game.
- `src/sim.js` is the rules, with no graphics, so it can be tested on its own.
- `src/sdf.js` sculpts the animals from blended blobs. `cow.js`, `critters.js`, `props.js`, `world.js` and `milk.js` build the scene.
- `src/audio.js` makes every sound in code. `src/ui.js` is the signs and screens. `src/main.js` ties it together.

Progress is saved in the browser's local storage.

## Test

```bash
npm test
```

The tests include simulated players, which check that every morning can be won by a steady hand and lost by a masher.
Set `BALANCE=1` to print how they did.

three.js 0.187.0 is bundled in `vendor/` under its MIT licence.
