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
| `npm run check:people` | load every avatar under Node and check the rig  |
| `npm run check:assets` | confirm the art set is complete and loadable    |
| `npm run db:push`   | create the tables in the database (Drizzle Kit)   |

Useful URLs while developing: `/?q=low|medium|high` forces a quality level, `/?debug` exposes the controller as `window.game`, `/api/health` reports whether a database is in use.

## Saving

Progress is always written to `localStorage` in the player's browser, so the game works offline and on a server with no database.

If you set `DATABASE_URL` (see `.env.example`) the same data is also kept in PostgreSQL, keyed by an anonymous per-browser id, and the server copy wins when both exist. The tables are created on first use; `npm run db:push` does the same ahead of time. Without the variable the three API routes answer `503 { "offline": true }` and the client simply carries on with its local copy.

## Deploying

The repo carries a `vercel.json` that pins the framework preset to Next.js. That matters: the repository was first imported into Vercel when it only contained a zip file, so the project was saved as framework "Other", and with that preset Vercel only publishes the `public/` folder — the site builds green and then answers 404 on `/`. The file makes every build use the Next.js builder regardless of the dashboard setting. No environment variables are required; add `DATABASE_URL` to enable server-side saves.

## Art assets

The town is drawn with scanned, public-domain art that **ships with the repository** (about 21 MB on top of the cast):

| folder                     | contents                                                | source                          |
| -------------------------- | ------------------------------------------------------- | ------------------------------- |
| `public/textures/*_{d,n,r}.webp` | 19 photoscanned PBR surfaces (colour, OpenGL normal, roughness) at 1024² | Poly Haven (CC0) |
| `public/textures/waternormals.jpg` | sea normal map                                  | three.js examples (MIT)         |
| `public/sky/{day,sunset,dusk,night}.webp` | 2048×1024 equirectangular skies made from HDRIs | Poly Haven (CC0)       |
| `public/photos/*.webp`     | 11 window interiors and framed pictures                 | generated images (see below)    |
| `public/models/props/*.glb` | 42 scanned props (benches, barrels, lamps, rocks, a car…), meshopt-compressed | Poly Haven (CC0) |
| `public/models/people/*.glb` | 12 rigged people (`Bip01` biped skeleton) + `dog.glb` (`beagle_*` bones), see below | Microsoft Rocketbox (MIT) |

How the set was prepared (the conversion is not part of the repo, the results are):

- **Surfaces**: Poly Haven's 1K JPG maps re-encoded as WebP; the roughness map is stored as greyscale, the normal map keeps its chroma. Each set is 0.1–1 MB instead of 1.5–3 MB.
- **Props**: Poly Haven's 1K glTF exports, simplified where a scan carried far more triangles than a prop needs (the 680k-triangle coast rocks are 14k now, the drill press 14k), textures resized to how large the prop is on screen (1024² for furniture and the car, 512² or 256² for a cassette player), WebP + `KHR_mesh_quantization` + `EXT_meshopt_compression`. Poly Haven's JPG texture sets lose the alpha channel, so the shrub and the potted plant have their official alpha maps merged back into the colour texture, and glass gets a fixed opacity. Everything together is 11.6 MB.
- **Skies**: `kloofendal_48d_partly_cloudy`, `belfast_sunset`, `qwantani_dusk_2` and `qwantani_moonrise` tone-mapped from HDR with a Reinhard curve fitted so that the median of the sky lands at a fixed brightness and only the sun or moon reaches white (the sky shader turns white back into a bright disc for bloom and the environment map). Each sky is rolled so its sun sits at the texture column the shader expects (`SUN_U` in `engine.ts`).
- **Photographs**: the interiors seen through windows and the pictures on the walls are AI-generated images made for this project; no third-party photographs are used.

**Everything still renders if a file is removed.** Each missing file is replaced at load time by a procedural stand-in of the same kind (`src/game/engine/standin-textures.ts`, `standin-models.ts`); the title screen then says how many files were substituted and the list is printed to the browser console. `npm run check:assets` reads the world description, confirms that every surface, sky, photograph and prop it asks for is on disk, and loads each prop through the real glTF path to check size, triangle count and the foliage cut-outs. Full credits are in `public/CREDITS.md`.

## Characters

The cast is built from the [Microsoft Rocketbox avatar library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT), which is what the animation data and the facial code were written for. Each avatar was chosen against the library's preview renders to fit the character the story describes:

| file | role | Rocketbox avatar |
| --- | --- | --- |
| `walt.glb` | Walt Brannock, harbourmaster | `Gardener_Male_01` |
| `nora.glb` | Nora Quill, the Lantern Café | `Female_Adult_14` |
| `marcus.glb` | Marcus Bell, joiner | `Wood_Male_01` |
| `amara.glb` | Dr. Amara Singh, Saltmere Surgery | `Medical_Female_02` |
| `vivian.glb` | Vivian Cross, Meridian Developments | `Business_Female_04` |
| `eli.glb` | Eli Bell, ten | `Male_Child_01` |
| `ped1.glb` – `ped4.glb` | townspeople | `Female_Adult_07`, `Delivery_Male_01`, `Male_Adult_03`, `Female_Adult_09` |
| `player_m.glb`, `player_f.glb` | the player | `Male_Adult_07`, `Female_Adult_04` |
| `dog.glb` | Biscuit | `Dog_Beagle_01` |

The FBX exports were converted to glTF with the following treatment (the conversion is not part of the repo, the results are):

- 2048² head and 1024² body textures as WebP; the library's specular maps turned into roughness maps so skin, cloth and leather read differently under the PBR lighting
- the normal maps re-handed from DirectX to the OpenGL convention glTF expects (checked numerically, not by eye)
- hair, lashes and brows keep the library's opacity maps as alpha-tested, double-sided materials
- meshes quantized and meshopt-compressed (`EXT_meshopt_compression`, `KHR_mesh_quantization`, `EXT_texture_webp`); the whole cast is about 20 MB
- the full `Bip01` facial rig is preserved, so the jaw moves while talking and the eyelids blink

`npm run check:people` loads all thirteen files through the real engine code under Node (no browser needed) and checks the rig contract, heights, blink travel and that the animations produce no NaNs. It is the test to run after touching any of these files or `src/game/engine/people.ts`.

## Layout

```
src/app            Next.js app router: page, layout, /api/{save,endings,health}
src/components     GameLoader (client boundary) and GameView (all UI)
src/game           story.ts (dialogue, endings), state.ts (save shape), game.ts (controller)
src/game/engine    three.js: engine (render loop, camera, sky, sea), world (town geometry),
                   people (avatars, dog), layout (coordinates), audio, build (asset cache),
                   standin-* (fallback art)
src/db             Drizzle schema and the lazy, optional connection
scripts            check-people.mts (avatar regression test), check-assets.mts (art set)
```
