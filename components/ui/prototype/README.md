# Rensora Labs · Mission Control (target design)

This is the ui station's north star: a clickable prototype built with Codex. The ui station's
`src/` should grow toward this look and these interactions, fed by live data from the simulation,
twin, and agents stations. Humans own this folder (agents read it, they don't edit it).

Interactive prototype of a hospital floor with synthetic data. All actions are local to the browser. Reload to reset the demo.

## Run locally

From this folder (`components/ui/prototype/`) run `python3 -m http.server 3000` and open http://localhost:3000. No build or API keys are required.

## Walkthrough

1. Open Room 06 and inspect the overdue reassessment.
2. Ask “What needs my attention right now?” and review the activity logs.
3. Review incoming admissions and approve a simulated staff move.
4. Ask “What if two nurses call in sick tomorrow?” and select **Compare shifts**.
5. Ask “What if we bring in a float nurse at 10 AM?” and drag the timeline across 10 AM.
6. Return to Floor and select the shift clock to explore daytime discharges.

## Scope

The map uses fixed illustrations and interactive overlays. Questions use local matching rules. Forecasts use illustrative calculations. This demo does not connect to clinical systems, send messages or change real rosters. Do not use it to make clinical or staffing decisions.

Jost and Lucide are bundled under the terms in jost-license.txt and icons-license.txt.

## Design tokens

Every size, color, radius and timing comes from `tokens.css` (five type sizes, a 4px spacing grid, three radii, one easing curve, the raked-sand palette). `style.css` is layout, `themes.css` is the Connected Sky component layer. If you need a value that isn't a token, add the token first.
