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

## Phone apps

`android/` and `ios/` wrap the same game with Capacitor. The app ID is `com.pizzatechies.milkthecow`;
it cannot change once an app is in a store, so settle it before then (it is in `capacitor.config.json`,
`android/app/build.gradle` and the Xcode project).

Every push that touches the game builds both apps on GitHub. Open the "Android app" or "iPhone app" run under Actions and look for
Artifacts: `apk`, `ipa`, and pictures of each app running in a simulated phone.

To build the APK yourself you need Node 24, Java 21 and the Android SDK:

```bash
npm ci && npm run apk
```

- **APK:** signed with a throwaway test key unless you add `android/keystore.properties` (see `android/app/build.gradle`).
  Each machine makes its own test key, and GitHub makes a new one every run. An APK signed with a different key
  will not install over an old one; uninstall first, which clears progress.
- **IPA:** unsigned. An iPhone will not open it until it is signed with an Apple account, either by a
  sideloading tool or by opening `ios/App/App.xcodeproj` in Xcode and choosing your team.
- **Orientation:** both apps are landscape only. In a phone browser held upright, the game asks the player to turn it.
- **Icons and splash:** `python3 tools/icons.py` recuts every size from Daisy's portrait (`tools/icon/daisy.png`) and
  the Pizza Technologies badge (`art/powered-by.png`). To change the portrait, edit `tools/icon/portrait.html`, run
  `npm start`, then `node tools/icon/render.cjs out.png tilt=0.07` (needs Playwright). The badge's logo is from
  pizzatechnologies.dpdns.org.

## Licences

three.js 0.187.0 is bundled in `vendor/` (MIT). Modak and Baloo 2 are bundled in `fonts/` (SIL Open Font License).
