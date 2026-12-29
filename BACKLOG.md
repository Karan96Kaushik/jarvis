# Palmstead backlog

Palmstead is an original hand-controlled city game in the browser. This list follows the supplied AR city backlog.
**Done** means built and checked with simulated hands, a stand-in camera picture or a mouse. Nothing here has been
tried by a person with a live camera yet.

| Milestone | State | Done | Still to do |
| --- | --- | --- | --- |
| 1. Camera and 3D scene | Done | Live camera behind a three.js city, permission errors, mouse fallback, camera clean-up | Rear camera on phones |
| 2. Hand tracking | Mostly done | Two hands, 21 points each, smoothing, pinch hysteresis, hold times, current gesture on screen, debug panel | Sensitivity settings; true left and right (hands are told apart by side of the screen); swipe |
| 3. Pinch interaction | Done | Pick up, carry, snap to the grid and set down, using buildings instead of a test cube. Red marker where there is no room | Outline on the building itself |
| 4. Miniature city | Part done | Island, river, roads, bridges, trees, varied buildings, traffic, day and night | Generated cities from a seed, districts, industry, street furniture |
| 5. City interaction | Mostly done | Place, move, resize and turn the city; raise, lower, carry and clear buildings; undo | Turning single buildings, building information panel |
| 6. Performance | Part done | Instancing (a full city is 11 draw calls), tracking in a worker, 3D engine loaded on demand, frame figures | Adaptive resolution; tests on real phones and in Safari. Levels of detail and chunks only if measurements call for them |
| 7. Gameplay | Part done | People, jobs, five growth stages, advice, saving | Money and building costs, catalogue, zoning, first-time tutorial |

## Where this differs from the supplied plan

| Plan | Here | Why |
| --- | --- | --- |
| Start with a single cube | Went straight to buildings | The shared pinch code was already working in the other games |
| New folder structure | Kept the existing one | Tracking is shared by three games, and rules, gestures, drawing and screen are already separate files |
| Fist cancels, point inspects | Fist clears a plot, raised fingers choose what to build | Building needs no menus this way. Undo covers cancelling |
| Surface detection through WebXR | The city is placed by hand on the picture | Works in every browser. It does not follow the room if the camera moves |

## Suggested next steps

1. Play it with a real camera and tune the values at the top of `builder.ts` and `poses.ts`.
2. Add the first-time tutorial and sensitivity settings.
3. Add money and building costs.
4. Add the rear camera and adaptive resolution, then test on phones.
