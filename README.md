# JARVIS, Rustbloom and Palmstead

Three things to do with your hands in front of a webcam, chosen from the main menu:

- **JARVIS**: a heads-up display with hand, head and eye tracking. The assistant and most panels are dummies.
- **Rustbloom**: combine rain, scrap, spark and spore to grow a drowned city back. Uses hands only, so the face model is not loaded.
- **Palmstead**: raise a 3D city on an empty island, over the live camera picture. Uses hands only.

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

## Rustbloom controls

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

Rustbloom is an original game: 142 elements to find plus 3 hidden extras, all in `src/rustbloom/elements.ts`. After
editing them, run `npm run check` to confirm everything can still be made. Icons are drawn for this app in
`src/rustbloom/icons.tsx`; elements not drawn yet use emoji.

## Palmstead controls

Build a city on an empty island, over your live camera picture. What is left to build is in [BACKLOG.md](BACKLOG.md).

| Do this | To |
| --- | --- |
| Hold up one, two or three fingers | Choose road, homes or shops |
| Hold up your little finger | Choose trees |
| Pinch and drag | Draw a road or plant trees |
| Pinch a plot and pull up | Raise a building |
| Pinch a building and move sideways | Pick it up and carry it. Up or down changes its height |
| Hold a fist | Clear what is under it |
| Pinch with both hands | Move, resize and turn the city |
| Hold up an open palm | Set the city down, while placing it |

With a mouse: drag to build, right-drag to turn, scroll to zoom, `1` to `5` to choose, `Ctrl`/`Cmd`+`Z` to undo. `D` or the
Debug button shows speed, hands seen and the current gesture. Buildings need a road beside them. Work and nearby trees bring people in, and more people allow taller buildings.

It uses [three.js](https://threejs.org) rather than Unity: it shares the page with the hand tracking, starts quickly and
loads only when Palmstead is chosen.

## Where things are

| File | Job |
| --- | --- |
| `src/tracking/camera.ts` | Webcam; sends frames to the workers |
| `src/tracking/worker.ts` | MediaPipe models, one worker each: hands on the GPU, face on the CPU |
| `src/tracking/demo.ts` | Scripted stand-in for a person |
| `src/tracking/process.ts` | Smoothing, prediction, pinch detection. Tuning values are at the top |
| `src/tracking/gaze.ts`, `src/calibration.ts` | Gaze model and its calibration |
| `src/rustbloom/rules.ts`, `elements.json` | Rustbloom recipes, with no screen code |
| `src/rustbloom/table.ts` | Rustbloom play: drag, merge, double pinch, shelf. Tuning values are at the top |
| `src/palmstead/city.ts` | Palmstead rules. `npm run check` tests them |
| `src/palmstead/poses.ts`, `builder.ts` | Hand signs, and what each gesture does. Tuning values are at the top |
| `src/palmstead/world.ts` | The 3D city |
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
