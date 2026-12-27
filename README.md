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
| Next radio station | R | The radio button |

## How it works

A teat empties while you squeeze and refills while you don't, so two hands taking turns beats mashing.
Each cow refills at her own pace, and a contented cow gives more. A week is seven mornings, then the county fair.

- `src/herd.js` holds the cows, days and shop. Change numbers here to retune the game.
- `src/sim.js` is the rules, with no graphics, so it can be tested on its own.
- `src/cow.js` brings the cows to life: a rigged model (`art/cow.json`), one painted hide per cow (`art/hide-*.webp`), hair, eyes, mouth and udder.
  `src/sdf.js` sculpts the smaller animals from blended blobs. `critters.js`, `props.js`, `world.js` and `milk.js` build the rest.
- `src/look.js` is the camera's side of the picture: depth of field, glow, film colour, and the three graphics levels
  (Fast, Balanced, Full). On its first run the game times a few pictures behind the splash, settles on what the device can draw
  smoothly, and remembers it; players can change it on the pause screen.
- `src/radio.js` is the barn radio. Eight stations play music written and performed by code. The ninth, Human FM, plays six
  recorded dance tracks (`audio/songs/`), one for each cow. Each plays to its end, and then the next one comes on.
- `src/audio.js` makes the other sounds. The moos are recordings of real cows, and the milk going into the pail is a real pail, in `audio/`. `src/ui.js` is the signs and screens. `src/main.js` ties it together.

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
- **Icons and splash:** `python3 tools/icons.py` recuts every size from Daisy's two portraits (`tools/icon/face.webp`,
  `whole.webp`; `flat.webp` is just her markings), the farm behind her (`farm.jpg`) and the Pizza Technologies badge (`art/powered-by.png`). The portraits are
  photographs of the cow in the game, lit by dozens of lights at once. To take a new one, run `npm start`, then
  `node tools/icon/render.cjs http://localhost:8080 out.png "w=1536&suns=8&skies=26&from=2.95,1.25,.1&at=1.76,1.335,0&fov=50"`
  (needs Playwright). The badge's logo is from pizzatechnologies.dpdns.org.

## The cow

`art/cow.json` and the hides are made by three scripts in `tools/cow`, run in this order. They need Python with numpy and Pillow,
Node, the original model as a `.glb`, and the `meshoptimizer` package.

```bash
python3 tools/cow/rig.py cow.glb work                      # bones, jaw, udder, horns
```

```bash
node tools/cow/thin.mjs work node_modules/meshoptimizer art/cow.json   # fewer triangles, packed small
```

```bash
python3 tools/cow/coats.py work art lie && python3 tools/cow/coats.py work art daisy   # then each other cow
```

## The songs on Human FM

The words are in `tools/songs/songs.json`. The singers and the band are an AI, [ACE-Step 1.5](https://huggingface.co/ACE-Music/acestep-v15-xl-turbo-diffusers),
run on an ordinary computer: no account, no fee, and about two minutes a song. To record them again, or to write new ones:

```bash
pip install torch diffusers transformers accelerate soundfile
python3 tools/songs/sing.py path/to/the/model takes --takes 1,2,3      # several goes at each song
```

Put the number of the best take in `songs.json`, then press the records:

```bash
python3 tools/songs/press.py takes
```

If a new song runs at a different speed, set its `bpm` in `src/radio.js` too.

## Licences

three.js 0.187.0 is bundled in `vendor/` (MIT). Modak and Baloo 2 are bundled in `fonts/` (SIL Open Font License).

The cow is based on ["Cow Skin"](https://sketchfab.com/3d-models/f79f2bc987f94c9ead02a36844e7c48b) by
[GSCreations](https://sketchfab.com/gscreations2508), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
It has been rigged, reshaped, thinned and repainted. The licence asks for this credit wherever the cow is used, so keep it
here and on the pause screen.

The recordings in `audio/` are public domain (CC0), from Freesound: 233127, 233128, 233129, 233130, 233133, 233134, 233138 and
233141 by JarredGibb, 700378, 700379 and 700380 by manofham, and 576555 by soupods (a cow in Santa Catarina, Brazil, milked by hand into a pail).
They have been trimmed and cleaned.

The songs in `audio/songs/` have original words and were sung and played by ACE-Step 1.5, whose code and weights are under the
MIT licence and whose makers allow its music to be used commercially. Please say they were made by AI wherever they are used.
