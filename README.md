![WikiGaia](docs/banner.svg)

# WikiGaia

**A living 3D atlas of notable humans.**
Every point is a life that began somewhere - 39,718 people from Wikipedia and Wikidata, placed at
their birthplaces on a turning Earth, with music, gaming, internet culture, live events and
migration as separate layers over the same globe.

> *Done by SubQ Savant 1.4*

[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![three.js](https://img.shields.io/badge/three.js-WebGL-000000?logo=three.js&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)](https://react.dev/)
[![layers](https://img.shields.io/badge/layers-6-e5686f)](#layers)
[![data](https://img.shields.io/badge/data-Wikidata%20%7C%20Wikipedia%20%7C%20USGS-6ea8ff)](#data-sources)

![WikiGaia screenshot](docs/screenshot.png)

## Why WikiGaia

Most "famous people" maps are one flat scatter of dots. WikiGaia is built as an instrument: one
engine, six lenses, and every number traceable to an open dataset.

- **One engine, every layer.** The globe, country index, timeline, search, dossier, identity card
  and comparison are dataset-agnostic. A layer is just a JSON snapshot plus a colour palette.
- **Real people, real places.** Birthplaces are Wikidata coordinates; country assignment runs
  against Natural Earth polygons, not guesswork.
- **Honest notability.** Ranking is the number of Wikipedia language editions a person has, and
  every country is capped so the map stays balanced instead of turning into a US/Europe blob.
- **Time is a first-class axis.** Scrub from 2800 BCE to today, or press play and watch five
  millennia fill in.
- **Artifacts you can share.** Country identity cards export as 1080x1350 PNGs; every country,
  person and layer has a deep link.
- **Live where it can be.** Earthquakes stream from USGS at runtime - no backend, no Worker.

## Layers

| Layer | What it shows | Entries | Countries |
| --- | --- | --- | --- |
| **People** | Notable humans at their birthplaces | 39,718 | 200 |
| **Music** | Music creators, coloured by genre family | 6,483 | 162 |
| **Gaming** | Studios by HQ, esports players, streamers, makers | 577 | 48 |
| **Internet** | Creators, bloggers, podcasters and platforms | 476 | 87 |
| **Live** | Today's USGS earthquakes, in real time | live | worldwide |
| **Connection** | Birth -> death arcs for the migration layer | 16,570 mapped | - |

## Features

| Navigate | Learn | Share |
| --- | --- | --- |
| Drag, zoom and auto-rotate the 8K Earth | Person cards: photo, description, calling, reach, coordinates | Country identity card as a 1080x1350 PNG |
| Layer tabs for every dataset | Country dossiers: callings, era span, most notable people | Country-vs-country comparison |
| Timeline scrubber with playback | Search across people and countries (`/`) | Deep links: `#layer=music&country=Kenya` |
| Click any country outline | Live earthquake magnitudes and places | Migration arcs toggled on demand |

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm run preview    # serve the production build
npm run validate   # sanity-check every committed dataset
```

## Data pipeline

Snapshots are generated once and committed under `public/data`, so the site stays static and
fast. Each pipeline caches per country under `scripts/cache` (gitignored) and resumes where it
stopped.

| Command | What it does |
| --- | --- |
| `npm run data` | People layer from Wikidata (`--only=KE,NG`, `--refresh`, `--tail`, `--per-country=500`) |
| `npm run data:music` | Music creators and genre families (`--exact` for oversized countries like the US) |
| `npm run data:gaming` | Game studios, esports players, streamers, makers |
| `npm run data:internet` | Internet creators, bloggers, podcasters, platforms |
| `npm run data:migration` | Place of death for every person, for the connection arcs |
| `npm run validate` | Duplicate ids, coordinate ranges, missing categories |

The refresh workflow (`.github/workflows/refresh-data.yml`) rebuilds every layer weekly and
commits the result, which redeploys the site automatically.

## Architecture

```
wikigaia/
  scripts/
    lib/core.mjs        shared WDQS client, country list, concurrency pool, polygon matcher
    build-data.mjs      People layer
    build-music.mjs     Music layer
    build-gaming.mjs    Gaming layer
    build-internet.mjs  Internet layer
    build-migration.mjs Birth -> death enrichment
    validate-data.mjs   dataset sanity checks
  src/
    components/         globe, panels, legend, timeline, search, cards, modals
    data/categories.ts  layer registry and palettes
    lib/                country aggregation, search, geo lookup, deep links, loaders
    store.ts            Zustand UI state
  public/
    data/               committed snapshots (people, music, gaming, internet, migration)
    textures/           8K Earth night texture, topology, star field
```

**Rendering.** All people in a layer are one `THREE.Points` draw call. Time and category filters
are uniforms in the vertex shader - scrubbing the timeline never rebuilds geometry.

**Country index.** Natural Earth 110m polygons, point-in-polygon with bounding-box prefiltering,
shared by the pipelines and the client (for live events).

**Layers.** `src/data/categories.ts` is the registry: each layer declares its data file, palette,
legend title and entry noun. Everything downstream reads from it.

## Notes on accuracy

- Notability is proxied by Wikipedia language-edition count - a documented proxy, not a measure
  of importance.
- Country buckets are capped (500 for People, 300 for the other layers) to keep the map balanced.
- Category families (callings, genres, scenes) come from Wikidata subclass trees plus keyword
  fallbacks; the heuristics live in the build scripts.
- Ancient birth years follow Wikidata's date precision and are approximate.
- Live earthquakes are the USGS all-day feed, not a prediction, and many occur at sea.

## Deployment

Cloudflare Pages at **wikigaia.pages.dev**: build command `npm run build`, output directory
`dist`, root directory empty, `NODE_VERSION=22`. Every push to `main` redeploys.

## Roadmap

- [x] People layer with callings, timeline, search and country dossiers
- [x] Music, Gaming and Internet layers on the same engine
- [x] Live world layer (USGS earthquakes)
- [x] Human connection arcs (birth -> death)
- [x] Country identity cards, comparison and deep links
- [x] 8K Earth texture with anisotropic filtering
- [ ] A country card that fuses every layer into one identity
- [ ] History and food layers from Wikidata
- [ ] Curated internet-culture dataset with sources
- [ ] Share cards for country comparisons
- [ ] Full screen-reader sign-off

## Data sources

- **Wikidata Query Service** (CC0) - people, occupations, genres, coordinates, sitelinks
- **Wikipedia** (CC BY-SA 4.0) - descriptions, images via Wikimedia Commons
- **USGS Earthquake Hazards Program** (public domain) - live earthquakes
- **Natural Earth** via `world-atlas` (public domain) - country outlines
- **NASA Earth Observatory** (public domain) - Earth at night texture, via Wikimedia Commons
- **three.js / three-globe examples** - topology and star field textures

## License

Code and content © Dakid Arts. Bundled catalog data keeps its own licenses, listed above.