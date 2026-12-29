# JARVIS and Alchemy

Two things to do with your hands in front of a webcam, chosen from the main menu:

- **JARVIS**: a heads-up display with hand, head and eye tracking. The assistant and most panels are dummies.
- **Alchemy**: combine four starting elements into 588 others. Uses hands only, so the face model is not loaded.

```bash
npm install
npm run dev
```

Open the address it prints, or add `?demo` for the JARVIS demo. The first start needs internet: the
MediaPipe models load from Google's servers. Video is processed in the browser and never leaves it.

Press `F`, or the corner-bracket button, for full screen. A pinch cannot enter full screen: browsers insist on a click or
a key. Calibrate gaze again after switching, because the screen area changes.

## JARVIS controls

| Do this | To |
| --- | --- |
| Pinch and drag | Move a panel (the mouse works too) |
| Pinch and release | Press a button |
| Pinch one panel with both hands | Resize it |
| Look at a panel | Focus it |
| `G` | Calibrate gaze: follow ten dots, about 15 seconds. Saved in this browser |
| `C` | Quick recentre, after you shift in your seat |
| `R` | Reset panels |

## Alchemy controls

| Do this | To |
| --- | --- |
| Pinch and drag | Move an element |
| Drop one on another | Combine them |
| Double pinch | Duplicate it. Keep the second pinch closed to drag the copy away |
| Pinch a shelf element and pull left | Take it out. Pinch and release places it for you |
| Pinch the shelf and move up or down | Scroll |
| Drop on the shelf | Put it away |

A mouse does the same, with a double click to duplicate. Progress is saved in the browser. Elements that go into no
recipe are hidden from the shelf unless you press Show finished.

The elements and recipes come from the [Little Alchemy wiki](https://little-alchemy.fandom.com/wiki/Elements_(Little_Alchemy_1)).
Run `node scripts/import-elements.mjs` to refresh them. The wiki's intro says 589 elements but its tables list 592; the
tables are used. Icons are emoji, not the original game's artwork. Little Alchemy belongs to its makers, so check the
rights before sharing this outside the team.

## Where things are

| File | Job |
| --- | --- |
| `src/tracking/camera.ts` | Webcam; sends frames to the workers |
| `src/tracking/worker.ts` | MediaPipe models, one worker each: hands on the GPU, face on the CPU |
| `src/tracking/demo.ts` | Scripted stand-in for a person |
| `src/tracking/process.ts` | Smoothing, prediction, pinch detection. Tuning values are at the top |
| `src/tracking/gaze.ts`, `src/calibration.ts` | Gaze model and its calibration |
| `src/alchemy/rules.ts`, `elements.json` | Alchemy recipes, with no screen code |
| `src/alchemy/table.ts` | Alchemy play: drag, merge, double pinch, shelf. Tuning values are at the top |
| `src/interaction.ts` | Turns pinches and gaze into drags, taps and focus |
| `src/overlay.ts` | Everything drawn on the canvas |
| `src/components/panels.tsx` | The panels. Add one by wrapping content in `<Panel>` |
| `src/store.ts` | Shared state. `say('...')` makes the assistant speak a line (text only) |

Any element with `data-tap` can be pressed by a pinch. To add a game, give `interaction.ts` a `Handler` (see `table.ts`) and
add it to `src/components/Menu.tsx`.

## Speed

The top strip shows camera frames, hand results and eye results per second. Measured on an M1 MacBook in Firefox, on
battery in Low Power Mode, with a real camera: display 60, hands 19.5, eyes 14. Before the workers, the models took about
110 ms a frame between them in Firefox, one after the other on the main thread.

- Full-screen filters, blending and constant animation slow the hand model down, because they share the GPU.
- Do not put both models on the GPU: in Firefox that was slower than one on each.
- Turn off Low Power Mode or plug in for more speed.

## Limits

Gaze is an estimate from head angle and iris position. It is good enough to pick a panel, not a button. Panels within
130 px of the gaze point count as looked at. Dim light hurts it; the app warns when the picture is too dark.
