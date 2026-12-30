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

## Next
1. Career mode: start cheap, earn from jobs, buy and upgrade cars.
2. Police Chase.
3. Time Attack events on the ridge and old roads.
4. Tune job timers with real play.
5. Buildings: no free realistic houses found; paid packs need a private repo.
