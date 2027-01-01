# JARVIS, Rustbloom, Palmstead and Wrecklight

Four things to do with your hands in front of a webcam, chosen from the main menu, and two more in a hidden one:

- **JARVIS**: a heads-up display with hand, head and eye tracking. The assistant and most panels are dummies.
- **Rustbloom**: combine air, earth, fire and water into 588 other elements. Uses hands only, so the face model is not loaded.
- **Palmstead**: build a city on a floating island, then break it. No score and no rules. Uses hands only.
- **Wrecklight**: drive a car or a spaceship anywhere in an endless city that is new every time, run people over, and take short cuts through the shops. Uses hands only.

In the hidden menu:

- **Galehook**: swing through the sky on two hooklines, after lighthouses that have got up and walked away. Uses hands only.
- **Attack on Titan** (`src/heavyhand/`): see through the eyes of the Attack Titan and throw a walled district at the Titans coming through the gate. Uses hands only.

To open the hidden menu, click or tap the name **JARVIS** on the main menu five times quickly, or add `?hidden` to the address. `Esc` or
**Main menu** closes it, and leaving either game brings you back to it. It keeps the two games out of sight, not locked: anyone who knows
the way in can play them. To move a game between the menus, add or remove `hidden: true` in `src/components/Menu.tsx`.

```bash
npm install
npm run dev
```

Open the address it prints, or add `?demo` for the JARVIS demo. The first start needs internet: the
MediaPipe models load from Google's servers. Video is processed in the browser and never leaves it.
Analytics load only after a visitor accepts them in the banner on the menu. Then a Google Tag Manager container runs whatever tags are
published in it. **Cookie choices**, at the foot of the menu, changes the answer. The container's ID is at the top of `src/consent.ts`.

Press `F`, or the corner-bracket button, for full screen. A pinch cannot enter full screen: browsers insist on a click or
a key. Calibrate gaze again after switching, because the screen area changes.

Press `H`, or the `?` button, in any of them for its controls. Starting the camera can be cancelled. If the camera stops, or
JARVIS or Rustbloom sees no hands for five seconds, a message says so.

In Palmstead, Wrecklight, Galehook and Attack on Titan the help panel also sets **picture quality**: Auto adjusts itself, Best keeps everything on, and
Fast leaves out the costly effects. The choice is saved in the browser. If lowering the picture does not make Galehook or Attack on Titan
any faster, as when a laptop's battery saver holds the screen at 30 frames a second, Auto puts it back.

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

A mouse does the same, with a double click to duplicate. Progress is saved in the browser; Start over is in the help panel.
On an upright phone the shelf sits along the bottom. Elements that go into no
recipe are hidden from the shelf unless you press Show finished.

The 592 elements (9 of them hidden extras) and their recipes are Little Alchemy's, taken from the
[Little Alchemy wiki](https://little-alchemy.fandom.com/wiki/Elements_(Little_Alchemy_1)) and kept in `src/rustbloom/elements.json`.
After editing them, run `npm run check` to confirm everything can still be made and has a picture of its own. Every icon
is drawn for this app, nearly all of them one line each in `src/rustbloom/drawings.ts`, whose notes explain the format.
None of the original game's artwork is used. Little Alchemy belongs to its makers, so check the rights before sharing this
outside the team.

## Palmstead controls

A toy, not a simulation: nothing to manage and nothing to unlock. What could come next is in [BACKLOG.md](BACKLOG.md).

| Do this | To |
| --- | --- |
| Hold up one, two or three fingers, or the little finger | Choose town, tower, road or trees |
| Pinch and sweep (town) | Grow buildings. Linger, or go over them again, to make them taller |
| Pinch and pull up (tower) | Raise a tower. Pinch a building and move sideways to carry it |
| Make a fist | Smash, whatever is chosen. Sweep the fist to keep smashing |
| Choose Meteor, pinch, hold, let go | Drop a meteor. A longer hold makes a bigger one |
| Choose Twister, pinch and drag | Pull a twister through the city |
| Pinch with both hands | Move, resize and turn the island |
| Hold up an open palm | Set the island down, while placing it |

**Fill the island** builds on every empty plot, **Break it all** takes everything down, and **Undo** flies broken pieces back
into place. **Change sky** goes through golden hour, night, morning and midday. **Pass time** lets a whole day go by in four minutes.

Over the camera, the city takes its light from the room: colour, brightness and the brighter side are read from the picture
about once a second. This is an estimate, not a measurement.

With a mouse: press and drag, right-drag to turn, scroll to zoom, `1` to `7` to choose, `Ctrl`/`Cmd`+`Z` to undo. `D` shows
speed, hands seen and the current gesture. The glow and the soft focus are left out while the camera runs, to leave graphics time for hand tracking.

By touch: one finger builds or breaks, two fingers move, turn and zoom. **Reset view** brings the whole island back.

The city is meant to look like an architectural model. Sixteen painted storeys and sixteen surfaces are drawn by code when
the game starts (`materials.ts`), and every building shares them, so variety costs almost no extra drawing work.

It uses [three.js](https://threejs.org) rather than Unity: it shares the page with the hand tracking, starts quickly and
loads only when Palmstead is chosen.

## Wrecklight controls

There is no way to lose. Hitting things keeps a run going. The car does about 54 km/h, 86 with a boost and 23 in reverse. Traffic keeps left.

**The city** has no edges and is different every time. It is made block by block in every direction as you drive, and blocks far behind are
dropped. It reaches about 135 metres at a standstill and 235 at full speed, less on phones and with a camera, and buildings rise and sink at
its edge. The round map shows how far it reaches. Blocks are terraces round a garden, closed blocks with towers, parks or a market square,
and some streets are closed to traffic. Come back to a place and it is as you left it, with what you broke still broken.

**Buildings:** the ones with lit glass fronts can be driven through: shops, which lead to the garden behind them, and the market hall. The
others are solid. Reverse if you get stuck.

**People** walk the pavements, cross at the zebras and shop. Most jump clear if they notice you, some later than others, and a third
never look up. Those you hit are thrown and tumble. There is no blood.

| With | Drive | Turn | Stop | Reverse | Boost | Climb, in the ship |
| --- | --- | --- | --- | --- | --- | --- |
| Both hands | Hold up two fists, like a steering wheel | Tilt them | Open both hands | Open one hand | Push them towards the camera | Raise or lower them |
| One hand | Hold up a fist | Move it left or right | Open it | Raise two fingers | Push it forward | Raise or lower it |
| Keys | Up or `W` | Left and right, or `A` and `D` | Let go, or Down | Hold Down or `S` | `Space` or `Shift` | `E` and `Q` |
| Mouse | Hold the button | Point left or right | Let go | Point below the car | `Space` | Point higher or lower |
| Touch | Hold a finger down | Slide it | Lift it | Hold Reverse | Hold Boost, or a second finger | Slide up or down |

Taking your hands away also brings the car to a stop. In reverse, turning works as in a real car. The ship can turn on the spot.

Small tilts steer gently and large ones fully. A slightly crooked hold is learnt as straight ahead. Each sign has to last a moment (about a
tenth of a second to stop, a quarter to reverse), so opening one hand slightly before the other does not reverse the car.

**Fists** are harder to recognise than open hands, so Wrecklight has its own hand detection. Each hand gets its own model and its own half of
the picture, and a lost one is searched for up close and followed by its looks meanwhile. If one hand still goes missing, the other keeps
turning the same wheel for four seconds, then steering eases over to one-hand driving. With both gone, the car stops after about a second.

`P` pauses, and so does leaving the tab. The best run is kept on the menu. `C` switches between car and ship. `I` shows speed, picture quality and steering figures.

The picture uses methods from large racing games, sized for a browser: light beyond screen brightness with film-style
exposure and glow, a little blur that follows real movement, puddles that reflect the street, long evening shadows, rooms behind
the lit windows, and vehicles that dent and shed parts. If the picture falls below about 50 a second it lowers sharpness
a little, then draws the city in, then drops reflections and blur. Only what the camera can see is drawn.

The people, cars, trees, most street objects and the buildings along the street are open source models, about 1.6 MB in all. The
taller blocks behind, the ship and the shop goods are made in code. The people come from Microsoft Rocketbox (MIT) and the rest from
Poly Pizza (CC0 and CC BY 3.0): [credits and licences](public/credits/wrecklight.txt), also linked from the help panel. Keep that
file with the models. To change the people, cars and street objects, download the originals it lists and run
`node scripts/make-models.mjs <folder>`. A building is its original file, compressed with gzip: put it in `assets/town/`, then
describe it in `town.ts` and in `HOUSES` in `blocks.ts`. The game fits buildings and trees to the street, and thins them for the
distance and for phones, while it loads.

## Galehook controls

An original game: its keeper, beasts, setting, music and rules were made for this app. The lighthouses have walked off into a sea of
cloud. Swing after them, pull the bolts out of each one, then dive at its lamp to send it back to sleep.

| Do this | With hands | With a mouse | By touch |
| --- | --- | --- | --- |
| Throw a line and swing | Pinch, or make a fist, and hold | Press and hold | Press and hold |
| Let go and fly | Open your hand | Let go | Lift your finger |
| Throw a second line | Use the other hand | Right button | Second finger |
| Pull out a bolt | Hold a glowing bolt, open when its ring turns gold | The same, letting go on gold | The same, lifting on gold |
| Lean | Move your hands left or right | Point left or right | Slide the finger |

Lines catch whatever is nearest to where you point, so aim need not be exact. Bolts have to be close; rock stacks and kites can be far away.
A line thrown at nothing keeps looking for a third of a second while you hold on. Let go while swinging up for extra speed. The faster you fly, the sooner a bolt works loose. Let go too early and it stays in, a little
looser; hold on past gold and the beast throws you off. Losing a bolt makes a beast cover the others for a while.

You have four lives. Light beams, flares, the bell and being thrown each cost one. Clouds never hurt: they bounce you back up, but cost you half your **Wind**,
which builds with every quick new line and makes everything faster. A coral kite mends one life. An arrow at the edge of the screen points to
a beast you cannot see, and turns red when it is about to shine.

| Hunt | What is different |
| --- | --- |
| Long Meg | Three bolts and one slow beam |
| The Harbour Pair | Bolts are shuttered until the beast shines, but cannot shut on one you are holding |
| The Long String | Flying buoys that tow you and drop flares |
| Old Toller | Two rounds of bolts, and a bell: be holding a line when it tolls |

Each hunt opens the next and gives one to three lights for your time. The all-night watch is always open and does not end. `P` pauses, `R` starts again, `M` and `N` turn sound
and music on or off, and `I` shows speed figures. With a camera, warnings and the gold ring last about a third longer.

## Attack on Titan controls

You stand as the Attack Titan behind the canal and throw whatever is in reach at the Titans coming through the gate.

| Do this | With hands | With a mouse or finger |
| --- | --- | --- |
| Pick something up | Pinch it | Press and hold it |
| Throw | Flick and open your hand | Flick and let go |
| Set it down | Open your hand while still | Let go while still |
| Catch a rock thrown at you | Pinch it in its yellow ring | Press on it |
| Punch a Titan up close | Make a fist | Click or tap it |

Nobody comes until you first pick something up. A pale ring marks what your free hand would grab. While you hold something, a gold ring marks
every nape: it takes double damage. A grey ring means that Titan is still beyond the canal, where a throw hurts half as much, so let it come closer.
Each Titan has a health bar, with a mark for each plate of armour left.

Legs trip, and a heavy hit on an arm knocks it off. The arm lands within reach, and hits hard when thrown back. Titans left alone heal, and
their arms grow back. Barrels explode, bells stun, Thunder Spears break all armour at once, and small Titans can be picked up and thrown.
Whatever you are holding blocks one blow. Five blows and you are down; each wave cleared gives one back. The next wave sets out while the
last Titan is still up. `P` pauses, `R` starts again, `M` turns sound on or off, and `I` shows speed figures. All sounds are made in code, and
come from the side and distance of whatever made them. The music is made up as you play and follows the fight. `N`, or the help panel, turns
it off on its own.

**Counter:** a ring closes on a Titan winding up. Punch when it turns white, and a double chime sounds, for double damage and a longer
stagger. With a camera, wind-ups last about a third longer. **Fury:** hits fill the meter, faster in a chain, and a full meter doubles all
damage for seven seconds. Some Titans sprint; any hit breaks their stride. The timings are at the top of `fight.ts`. The drawn look
(outlines, speed lines, two-tone impact frames) is in `src/wrecklight/lens.ts`, switched on by `scene.ts`. Speed lines and impact frames stay
off when the device asks for reduced motion.

There are five battles, each opened by winning the one before, and an endless defence that is always open:

| Battle | To win |
| --- | --- |
| Battle of Trost | Fell everyone who comes through the gate |
| Forest of Giant Trees | Defeat the Female Titan |
| Clash on Wall Rose | Break or fell six Armored Titans |
| Return to Shiganshina | Hold out for ninety seconds |
| The Colossal Descent | Bring down the Colossal Titan, who changes at each third of its strength |

Battles won are saved in the browser. In AR the places are hidden, because the fight is in your room.

With a camera the fight starts in **AR**: the district goes, and the Titans walk about in your own room, lit to match it and casting
shadows on the floor. The AR button, or `V`, switches between the two. This is AR on a laptop screen, using its webcam. The floor is
assumed to be level and in front of you, not measured, and furniture does not hide the giants. Headsets are not supported.

Distant giants pass behind people in the picture, you included, and still show faintly so you can aim. Close ones step in front. A
small model finds people in each picture, in the browser like the rest. The help panel turns this off. If the model cannot load, the
game plays on without it. The depth people stand at and how much they hide are `stand` and `hide`, at the top of `scene.ts`.

## Where things are

| File | Job |
| --- | --- |
| `src/tracking/camera.ts` | Webcam; sends frames to the workers |
| `src/tracking/worker.ts` | MediaPipe models, one worker each: hands on the GPU, face on the CPU |
| `src/tracking/driving.worker.ts` | Wrecklight's own hand detection, made for fists. Two hand models on the GPU |
| `src/tracking/fists.ts` | Where that looks for each hand, and how it follows a lost one. Tuning values are at the top. `npm run check` tests it |
| `src/tracking/demo.ts` | Scripted stand-in for a person |
| `src/tracking/process.ts` | Smoothing, prediction, pinch detection. Tuning values are at the top |
| `src/tracking/gaze.ts`, `src/calibration.ts` | Gaze model and its calibration |
| `src/rustbloom/rules.ts`, `elements.json` | Rustbloom recipes, with no screen code |
| `src/rustbloom/table.ts` | Rustbloom play: drag, merge, double pinch, shelf. Tuning values are at the top |
| `src/palmstead/city.ts` | What stands where, undo, and Fill. `npm run check` tests it |
| `src/palmstead/poses.ts`, `builder.ts` | Hand signs, and what each gesture does. Tuning values are at the top |
| `src/palmstead/world.ts` | The 3D view: growing, breaking, cars, camera. Tuning values are at the top |
| `src/palmstead/shapes.ts` | What buildings, trees and roads are made of |
| `src/palmstead/materials.ts` | Façades, surfaces and leaves, and how light falls on them |
| `src/palmstead/rubble.ts` | Falling towers, debris, and pieces flying back |
| `src/palmstead/sky.ts`, `effects.ts` | Skies, the passing day, island, water and clouds; smoke, sparks and shockwaves |
| `src/palmstead/life.ts` | Cars, people, cranes and boats |
| `src/palmstead/occlusion.ts` | Soft shadows in corners and where buildings meet the ground |
| `src/palmstead/room.ts` | Reads the room's light from the camera |
| `src/wrecklight/blocks.ts` | Wrecklight's endless map: streets and blocks from one seed, with no screen code. Tuning values are at the top |
| `src/wrecklight/race.ts` | Wrecklight's driving, traffic, people and crashes, and which blocks are loaded, with no screen code. Tuning values are at the top. `npm run check` tests it |
| `src/wrecklight/pilot.ts` | Turns hand signs, keys, mouse and touch into driving. Tuning values are at the top. `npm run check` tests it with made-up hands |
| `src/wrecklight/minimap.ts` | The round map |
| `src/wrecklight/street.ts` | Wrecklight's 3D view, crashes and camera. Tuning values are at the top |
| `src/wrecklight/models.ts`, `surfaces.ts` | The shapes made in code; house fronts, glass, the ground, signs and how people move |
| `src/wrecklight/kit.ts`, `assets/` | Opens the downloaded models. `scripts/make-models.mjs` packs the people, cars and street objects |
| `src/wrecklight/town.ts`, `mixed.ts` | Fits the downloaded buildings and trees to the street and makes lighter versions; draws many different shapes in one go |
| `src/wrecklight/lens.ts` | Glow, motion blur, colour and the quality levels |
| `src/galehook/flight.ts` | Galehook's lines, swinging, bolts and dangers, with no screen code. Tuning values are at the top |
| `src/galehook/beasts.ts`, `hunts.ts` | How the lighthouses walk and attack; who is out in each hunt, and the words. `npm run check` plays them all |
| `src/galehook/reins.ts` | Turns hands, mouse and touch into lines |
| `src/galehook/scene.ts`, `models.ts`, `air.ts` | Galehook's 3D view and camera, the shapes in it, and its skies and clouds |
| `src/galehook/sound.ts` | Galehook's sounds and music |
| `src/heavyhand/fight.ts` | Attack on Titan's things, giants, throws and waves, with no screen code. `npm run check` tests it |
| `src/heavyhand/levels.ts` | The levels: place, waves, goal and words. `npm run check` plays them all |
| `src/heavyhand/grip.ts` | Turns hands, mouse and touch into grabbing, throwing and punching. Tuning values are at the top |
| `src/heavyhand/sound.ts`, `music.ts` | Attack on Titan's sounds and music. Tuning values are at the top |
| `src/heavyhand/scene.ts`, `models.ts` | Attack on Titan's 3D view, and the shapes in it |
| `src/tracking/people.ts` | The mask of people in the camera picture, used by Attack on Titan's AR |
| `src/quality.ts`, `gpu.ts` | The picture quality setting; graphics time per picture, shown by `D` and `I` where the browser allows |
| `src/controls.ts`, `src/components/Help.tsx` | The controls listed in the help panel and on the menu |
| `src/components/Safety.tsx` | Loading, camera trouble and crash messages |
| `public/menu/` | Pictures of the 3D games for the menu, taken from the games |
| `src/interaction.ts` | Turns pinches and gaze into drags, taps and focus |
| `src/overlay.ts` | Everything drawn on the canvas |
| `src/components/panels.tsx` | The panels. Add one by wrapping content in `<Panel>` |
| `src/store.ts` | Shared state. `say('...')` makes the assistant speak a line (text only) |

Any element with `data-tap` can be pressed by a pinch. To add a game, give `interaction.ts` a `Handler` (see `table.ts`) and
add it to `src/components/Menu.tsx` and `src/controls.ts`.

## Speed

The top strip shows camera frames, hand results and eye results per second. Measured on an M1 MacBook in Firefox, on
battery in Low Power Mode, with a real camera: display 60, hands 19.5, eyes 14. Before the workers, the models took about
110 ms a frame between them in Firefox, one after the other on the main thread.

- Full-screen filters, blending and constant animation slow the hand model down, because they share the GPU.
- Do not put both models on the GPU: in Firefox that was slower than one on each.
- Turn off Low Power Mode or plug in for more speed.

Palmstead and Wrecklight, measured on 29 December 2026 in the Claude app's built-in browser at 1280 by 764: Palmstead 57 to
59 pictures a second, also while breaking everything; Wrecklight 60. With a camera both are held to 30, to leave graphics
time for hand tracking. That test used a stand-in video, and phone sizes were only simulated.

Those figures are from before Palmstead gained people, corner shadows and bounced light. Afterwards the test browser was
capped at about 30 pictures a second, so graphics time was measured instead, on the same view 2160 pixels wide: 29.3 to
29.5 ms before and 30.5 to 31.4 ms after. On Auto the game lowers sharpness, then effects, when that is too much.

Wrecklight with its downloaded models, 30 December 2026, over about a minute of simulated driving: at 1280 by 764 a middle value of
407,000 triangles a frame (up to 572,000) and at most 143 draw calls; at phone size 266,000 (up to 366,000) and 137. That includes
the downloaded buildings and trees, which added 1 to 4 ms to a frame at the larger size, taking turns with the version before them
on a busy computer. The smooth-running rate was not measured again, and no real phone was used.

## Limits

Gaze is an estimate from head angle and iris position. It is good enough to pick a panel, not a button. Panels within
130 px of the gaze point count as looked at. Dim light hurts it; the app warns when the picture is too dark.
