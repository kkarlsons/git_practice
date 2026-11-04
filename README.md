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

Each turn is one day. Set your policies, then press **Advance** (or Space).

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
js/ui.js           rendering and input
tools/sim-test.js  headless balance check
```

## Balance testing

The simulation has no DOM dependencies, so it runs in Node. This plays 200 seeded games for each of three scripted strategies and reports the outcomes:

```sh
node tools/sim-test.js
```

Current tuning: doing nothing almost always ends in revolution, one sensible change at the start wins about 1 game in 7, and adjusting every day wins consistently.
