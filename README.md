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

## Deploying

The repo carries a `vercel.json` that pins the framework preset to Next.js. That matters: the repository was first imported into Vercel when it only contained a zip file, so the project was saved as framework "Other", and with that preset Vercel only publishes the `public/` folder — the site builds green and then answers 404 on `/`. The file makes every build use the Next.js builder regardless of the dashboard setting. No environment variables are required; add `DATABASE_URL` to enable server-side saves.

## Art assets

The world was designed around scanned assets that are **not part of this repository** (they are large, and some are redistributed under their own licences):

| folder                     | contents                                                | source                          |
| -------------------------- | ------------------------------------------------------- | ------------------------------- |
| `public/textures/*_{d,n,r}.webp` | PBR surfaces (diffuse, normal, roughness), 16 sets | Poly Haven (CC0)                |
| `public/textures/waternormals.jpg` | sea normal map                                  | three.js examples (MIT)         |
| `public/sky/{day,sunset,dusk,night}.webp` | equirectangular skies                   | Poly Haven (CC0)                |
| `public/photos/*.webp`     | window and picture-frame photographs                    | Pexels                          |
| `public/models/props/*.glb` | 20 scanned props (benches, barrels, lamps, a car…)     | Poly Haven (CC0), meshopt       |
| `public/models/people/*.glb` | 12 rigged people (`Bip01` biped skeleton) + `dog.glb` (`beagle_*` bones) — **included**, see below | Microsoft Rocketbox (MIT) |

The motion-capture files (`public/models/people/anim_m.json`, `anim_f.json`) and the characters ship with the code; the surfaces, skies, photographs and props do not.

**Everything still renders without them.** Each missing file is replaced at load time by a procedural stand-in of the same kind (`src/game/engine/standin-textures.ts`, `standin-models.ts`): tileable brick, plaster, slate and plank surfaces; graded skies with a sun; simple photographs; low-poly props sized to fit their slots; jointed mannequins with an idle/walk/run/talk cycle; and a dog with the bone names the gait code drives. The title screen shows how many files were substituted, and the full list is printed to the browser console. Drop the real files into the paths above and they are used automatically — no code changes needed. Full credits are in `public/CREDITS.md`.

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
scripts            check-people.mts (avatar regression test)
```
