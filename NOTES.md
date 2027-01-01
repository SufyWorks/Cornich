# Corniche 2: where it stands (31 Dec 2026)

Open index.html through a local web server (for example `npx serve .`) to play. The game runs from dist/game.js; the source is in js/.

Rebuild after editing js/:
esbuild js/main.js --bundle --format=esm --minify --target=es2020 --outfile=dist/game.js
(three.js 0.165 is aliased in; see the build command used before.)

## Done
- Map: coast with two cliff headlands, a cove, a mountain. About 23 km of road: corniche, old valley road, ridge road, spurs to the cove beach, lighthouse, Porto quay and forest campsite.
- Scanned Poly Haven assets (CC0): olive, carob and fir trees (16-view sheets), bushes, grass tufts, ground textures, rock faces, cliffs, boulders.
- Modes: Free Drive, Taxi, Delivery, Time Attack. Police Chase and Career shown as coming soon. N switches mode.
- Skill chain in every mode: drift, near miss, air, speed, clean driving.
- GPS routing over the network, blue line on the minimap.
- Villages (js/village.js): about 200 generated Mediterranean houses in Marina, along the old road, in a hamlet higher up and round Porto. Plaster, stone and whitewashed cottages; shutters, balconies, triple arches, tiled hip and gable roofs, flat roofs with tanks and solar heaters. Textures from Poly Haven (tex/village). Lots are levelled into the terrain; every house has a collision box.
- Marina square: fountain, bell tower, cafe tables, palms, shops round three sides.
- Porto harbour: stone quay, wooden pier, fishing boats, an old ship at anchor, buoys, a boulder breakwater with a harbour light.
- Job timer: worked out from the route itself (bends, climbs, braking and acceleration), then given slack per passenger or cargo.
- Road fixes: the junctions are now gentle (max grade 15%, tightest bend 12.7 m, except the campsite dead end).

## Next
1. Career mode: start cheap, earn from jobs, buy and upgrade cars.
2. Police Chase.
3. Time Attack events on the ridge and old roads.
4. Tune job timers with real play.
5. Interiors and props for the houses; more boats in the harbour.
