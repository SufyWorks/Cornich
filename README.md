# Corniche

![Corniche](docs/banner.png)

*The sea on one side. The city on the other.*

A 3D driving game by SufyWorks that runs in the browser. You drive around an open city with a highway, a boulevard grid, side streets, a coast road and a mountain climb. You can race three AI rivals, set times against your own ghost, run deliveries and crash into things.

Built with [three.js](https://threejs.org). No game engine and no install. It's a static site, so any web server can host it.

## Play

**Online:** turn on GitHub Pages for this repo (Settings → Pages → Deploy from branch → `main`, folder `/`). The game will be at `https://<your-username>.github.io/corniche/`.

**Locally:** the game loads its files with `fetch`, so opening `index.html` straight from your disk won't work. Run a small server from the repo folder instead:

```
npx serve .
```

or

```
python3 -m http.server
```

Then open the address it prints. Use a desktop browser; Chrome and Edge work best. There are no touch controls yet.

## Controls

| Key | Action |
|---|---|
| W / S | Accelerate, brake, reverse |
| A / D | Steer |
| Space | Handbrake |
| 1–4 | Switch car |
| C | Inside or outside view |
| F | Get out, get in |
| V | Fly, on foot |
| M | Map and teleport |
| R / H | Radio, horn |
| X | Flip back upright |
| G | Start an event at a yellow marker |
| L | Events tab: pick a race or time trial, or go to its start |
| J | Delivery job, or cancel it |
| F2 | Test bench for the cars |
| Tab | Hide the controls card |
| Esc | Menu |

A gamepad works too.

## What's in it

- **Driving:** a full vehicle model, with suspension, tyre slip, an automatic gearbox, traction and stability control, and aerodynamics. Each car has its own engine, weight and drivetrain.
- **Crashes:** damage comes from how much energy the impact absorbs and where it lands, not from your speed alone. Hits to the front, a corner, the side or the roof each break different things. Traffic cars have their own mass and get pushed, spun or wrecked.
- **Events:** five routes, each with a race against three rivals and a time trial against your best run. There are also speed traps, jumps, collectable tokens and delivery jobs.
- **World:** a procedurally generated city in six districts, each with its own architecture: about 60 building designs, from a diagrid tower and a Damascene courtyard house to a Paris-style apartment block, a Gothic Quarter house and a pueblo villa. There's also an Art Deco avenue, interiors behind the windows, parks, terrain, a river and the sea. Traffic and pedestrians fill the streets.
- **Light and weather:** a day and night cycle, golden hour and blue hour, rain, and image-based lighting.
- **Sound:** a synthesised engine for each car, recorded crash, tyre and ambient sounds, race music written live in the browser, a lo-fi radio, and the option to play your own music files.

## Building from source

`dist/game.js` is committed, so the game runs without a build step. If you change anything in `js/`, rebuild the bundle:

```
npm install
npm run build
```

## Project layout

```
index.html   page, HUD and menus
js/          game source (ES modules)
dist/        bundled game.js loaded by index.html
data/        car models (glTF with Meshopt compression, base64)
music/       radio tracks (Opus in WebM, base64)
sfx/         sound effects pack (base64)
tex/         textures and HDR lighting
```

## Credits and licence

The game's code is under the MIT licence; see [LICENSE](LICENSE). The art, sound and music come from other authors and keep their own licences. They are listed in [CREDITS.md](CREDITS.md).
