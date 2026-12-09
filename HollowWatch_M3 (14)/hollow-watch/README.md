# Hollow Watch

A first-person paranormal investigation horror game for Android, inspired by the gameplay of Phasmophobia (original code and original procedural assets). Built from scratch with a custom **WebGL2 engine in JavaScript** and a thin **Kotlin WebView shell**. No Unity, Unreal or Godot.

**Current state: Milestone 2** — a playable house (living room, kitchen, bedroom, bathroom, hallway, storage) with animated doors, locks and keys, drawers, notes, light switches, an inventory and a universal interaction system. It is **not yet a game**: no ghost, no equipment, no objectives, no audio. See [STATUS.md](STATUS.md) for exactly what works and what was tested.

**Try it:** you start in the hallway. Find the way into the bedroom (hint: read the notes), then the storage room.

## Run it in a browser (desktop or phone)
```bash
npm run serve        # then open http://localhost:8080
```
Desktop: WASD move · Shift sprint · C crouch · **E use** · F flashlight · I inventory · click the canvas for mouse look.
Touch: left half = move stick, right half = look, buttons: Use, Sprint, Crouch, Light, Bag.
URL options: `?debug` (FPS/position/draw-call overlay), `?q=low|med|high` (quality preset), `?scale=0.7` (render resolution), `?level=test` (the M1 test rooms), `?seed=1`.

## Build the APK (no local Android setup needed)
1. Push this repository to GitHub.
2. Open the **Actions** tab → **CI** (runs automatically on push, or use *Run workflow*).
3. When the `android-apk` job finishes, download the **hollow-watch-debug-apk** artifact and unzip it.
4. Copy `app-debug.apk` to your phone and install it (allow "install unknown apps" when asked).

The Android build has never been compiled by the author's environment. If the job fails, open the log and fix or report the error.

To build locally instead: install Android Studio (JDK 17, SDK 34), then `gradle -p android assembleDebug`.

## Tests
```bash
npm test                 # unit tests (Node 22+)
pip install playwright pillow numpy && playwright install chromium
npm run e2e              # headless-browser tests (M1 regression + M2 playthrough); screenshots go to docs/screenshots
```

## Layout
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Roadmap: M2 house + doors ✔ · M3 ghost AI · M4 equipment · M5 investigation · M6 progression/Android polish · M7 optimisation · M8 environments · M9 multiplayer.

## Licence
Add your own licence before publishing. All textures are generated in code; there are no third-party assets.


## M3 development build — ghost AI foundation

M3 now includes a single deterministic ghost (`ghost.main`) in the house simulation. It can roam between rooms using doorway metadata, manifest, emit seeded paranormal-event signals, detect a nearby player, enter a hunt state, pursue the player, and enter a cooldown. Ghost state is included in snapshots, restore and the simulation hash. A low-poly silhouette is rendered during manifestations and hunts.

The M3 implementation is a foundation, not a finished Phasmophobia-style ghost system: event signals are not yet connected to sound playback, light flicker or object physics; hunting has no player damage/death system; and the browser/mobile build still needs hands-on validation. See `STATUS.md` for verified and pending work.
