# Saltmere

A small, realistic 3D life simulator in the browser: you come back to the seaside town you left eleven years ago and have seven days, a house, a dog, a debt and twelve possible endings before Lantern Night.

Built with Next.js 16, React 19, three.js and Tailwind 4. Saves and the endings tally can be kept in PostgreSQL through Drizzle, but the game runs fully without a database.

## Running it

```bash
npm install
npm run dev          # http://localhost:3000
```

Other scripts:

| script              | what it does                                      |
| ------------------- | ------------------------------------------------- |
| `npm run build`     | production build (works without `DATABASE_URL`)   |
| `npm start`         | serve the production build                        |
| `npm run check`     | `tsc --noEmit` + `eslint .`                       |
| `npm run db:push`   | create the tables in the database (Drizzle Kit)   |

Useful URLs while developing: `/?q=low|medium|high` forces a quality level, `/?debug` exposes the controller as `window.game`, `/api/health` reports whether a database is in use.

## Saving

Progress is always written to `localStorage` in the player's browser, so the game works offline and on a server with no database.

If you set `DATABASE_URL` (see `.env.example`) the same data is also kept in PostgreSQL, keyed by an anonymous per-browser id, and the server copy wins when both exist. The tables are created on first use; `npm run db:push` does the same ahead of time. Without the variable the three API routes answer `503 { "offline": true }` and the client simply carries on with its local copy.

## Art assets

The world was designed around scanned assets that are **not part of this repository** (they are large, and some are redistributed under their own licences):

| folder                     | contents                                                | source                          |
| -------------------------- | ------------------------------------------------------- | ------------------------------- |
| `public/textures/*_{d,n,r}.webp` | PBR surfaces (diffuse, normal, roughness), 16 sets | Poly Haven (CC0)                |
| `public/textures/waternormals.jpg` | sea normal map                                  | three.js examples (MIT)         |
| `public/sky/{day,sunset,dusk,night}.webp` | equirectangular skies                   | Poly Haven (CC0)                |
| `public/photos/*.webp`     | window and picture-frame photographs                    | Pexels                          |
| `public/models/props/*.glb` | 20 scanned props (benches, barrels, lamps, a car…)     | Poly Haven (CC0), meshopt       |
| `public/models/people/*.glb` | 12 rigged people (`Bip01` biped skeleton) + `dog.glb` (`beagle_*` bones) | Microsoft Rocketbox (MIT) |

Only the two motion-capture files (`public/models/people/anim_m.json`, `anim_f.json`) ship with the code.

**Everything still renders without them.** Each missing file is replaced at load time by a procedural stand-in of the same kind (`src/game/engine/standin-textures.ts`, `standin-models.ts`): tileable brick, plaster, slate and plank surfaces; graded skies with a sun; simple photographs; low-poly props sized to fit their slots; jointed mannequins with an idle/walk/run/talk cycle; and a dog with the bone names the gait code drives. The title screen shows how many files were substituted, and the full list is printed to the browser console. Drop the real files into the paths above and they are used automatically — no code changes needed. Full credits are in `public/CREDITS.md`.

## Layout

```
src/app            Next.js app router: page, layout, /api/{save,endings,health}
src/components     GameLoader (client boundary) and GameView (all UI)
src/game           story.ts (dialogue, endings), state.ts (save shape), game.ts (controller)
src/game/engine    three.js: engine (render loop, camera, sky, sea), world (town geometry),
                   people (avatars, dog), layout (coordinates), audio, build (asset cache),
                   standin-* (fallback art)
src/db             Drizzle schema and the lazy, optional connection
```
