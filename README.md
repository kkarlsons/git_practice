# FROSTLINE

A browser-based survival and management game about keeping a perpetual train, and the society aboard it, in balance as it circles a frozen world.

The world froze seventeen years ago. The only warm place left is a train that can never stop. You are its new Conductor. Bring the Frostline 6,000 km around the circuit to Halvard Terminus without letting it freeze, starve or tear itself apart.

## Play

There's no build step and nothing to install. Open `index.html` in any modern browser.

Or serve the folder locally:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

Progress autosaves in your browser.

## How it works

The game is a top-down map of a frozen world. Your train drives a loop of track through eight regions: ash plains, a mountain pass, a frozen sea, a drowned city, a tunnel, a glacier, a whiteout steppe and the terminus yards.

Time runs on its own and the train never stops rolling. Each day ends with a short night: the map darkens, the windows and the headlight glow, and dawn brings the next day's news. **Space** pauses, the 1×/2×/4× buttons change the pace, and **Next day** (or N) skips to the next midnight. Every decision pauses the clock. Drag to pan, scroll or pinch to zoom, and click any car to inspect, repair or decouple it.

The soundscape is generated live in the browser: wind that changes with the region, the rumble and clack of the rails, a low drone at night and bells for events. Toggle it with the speaker button or M.

Every system lives in a drawer on the dock: Passengers, Labour, Engine, Train and Log. The class bars on the left and the resource bar on top stay visible the whole time.

| System | What you control | What it affects |
|---|---|---|
| **Passengers**: Tail, Third, Second and First Class | Rations and heat for each class | Mood. Inequality between classes causes resentment, and First Class expects luxury. |
| **Unrest** | Guards and the security posture | Low mood builds unrest. At 100 there's an uprising, and the third uprising is a revolution. |
| **First Class loyalty** | Keeping them comfortable | The guards are loyal to First Class. If First Class mood falls to 12 or below, you're deposed. |
| **Labour** | Workers in the greenhouse, water works, engine crew, workshop and guard posts | Food, water, engine output, spare parts and order. Overwork hurts mood. Morale scales all output. |
| **Power** | Throttle (Coast, Cruise or Full) | The engine powers heating and life support first, then traction. Mountains need far more traction. If the train stalls for 3 days, it freezes for good. |
| **Cars** | Repair, build or decouple | Cars wear down. Extra cars add capacity but also weight. |

Events along the route, such as blights, avalanches, stowaways, galas and strikes, force trade-offs. Every new stretch of track has an abandoned station you can scavenge.

## Project layout

```
index.html         page shell
css/style.css      all styling
js/data.js         classes, cars, route, policies (tuning numbers live here)
js/sim.js          simulation core: state, economy, the day step (no DOM)
js/events.js       event deck
js/audio.js        generated ambience and bells (Web Audio, no files)
js/map.js          procedural world map, track, train, day/night, camera
js/ui.js           HUD, drawers, modals and input
tools/sim-test.js  headless balance check
tools/build-single.py  bundles everything into one HTML file for hosting
```

## Balance testing

The simulation has no DOM dependencies, so it runs in Node. This plays 200 seeded games for each of three scripted strategies and reports the outcomes:

```sh
node tools/sim-test.js
```

Current tuning: doing nothing almost always ends in revolution, one sensible change at the start wins about 1 game in 7, and adjusting every day wins consistently.
