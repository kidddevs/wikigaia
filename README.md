# WikiGaia

An interactive 3D atlas of notable humans. People are drawn from Wikipedia and
Wikidata, grouped by calling and century, and placed at their birthplaces on a
dark, slowly turning Earth.

Inspired by Topi Tjukanov's *Notable People* map and the research of Morgane
Laouenan and colleagues on the pantheon of human notability - rebuilt here as a
time-travelling globe with country dossiers, search, category filters and a
shader-driven constellation of lives.

## The experience

- **A 3D Earth** with country outlines, an atmosphere and a star field.
- **Every person as a point** coloured by calling and sized by how many
  Wikipedia language editions cover them.
- **Seven callings** - Leadership, Science, Sports, Culture, Enterprise,
  Thought, Exploration - each filterable.
- **A timeline** from antiquity to today: scrub or play history and watch the
  map fill up century by century.
- **Country dossiers**: click a country for its people, callings and most
  notable lives.
- **Identity cards**: export a shareable 1080x1350 poster for any country.
- **Country comparison**: put two countries side by side - lives, callings,
  eras and most notable people.
- **Search** for any person or country (press `/`).

## Stack

- Vite + React + TypeScript
- Three.js via `react-globe.gl` for the globe
- A custom GPU points layer: one draw call for every person, with the time and
  category filters running in the vertex shader
- Zustand for UI state

## Data

`scripts/build-data.mjs` queries the Wikidata Query Service country by
country, keeps people with a meaningful number of Wikipedia sitelinks,
classifies their occupations onto display categories, assigns each person to a
country polygon and writes `public/data/people.json`.

```bash
npm run data                              # full rebuild (slow, needs network)
node scripts/build-data.mjs --only=KE,NG   # a subset
node scripts/build-data.mjs --refresh      # ignore the local cache
```

Fetches are cached per country under `scripts/cache` (gitignored), so an
interrupted run resumes where it left off. Source data: Wikidata (CC0),
Wikipedia (CC BY-SA 4.0). Country outlines: Natural Earth via `world-atlas`.
Earth at night texture: NASA Earth Observatory (public domain), via Wikimedia
Commons, downscaled to 8K.

## Development

```bash
npm install
npm run dev
npm run build
```

## Deployment

Cloudflare Pages: build command `npm run build`, output directory `dist`.

The atlas is served as a static snapshot so it stays fast and reliable. A
scheduled GitHub Action (`.github/workflows/refresh-data.yml`) rebuilds the
snapshot weekly and commits it, which triggers a fresh Pages deployment.

## Roadmap

WikiGaia is designed as a multi-layer atlas: People is the first layer, and the
same globe, country index and dossier can host Music, Gaming, History, Food and
other cultural layers.

## Layers

One globe, one country index, one timeline - several datasets:

| Layer | Source | Entries |
| --- | --- | --- |
| People | Wikidata humans with a birthplace, capped per country | 22,190 |
| Music | Music creators with genres, classified into seven families | 6,202 |
| Gaming | Game studios by HQ, esports players, streamers and makers | pipeline ready |
| Internet | Creators, bloggers, podcasters and social platforms | pipeline ready |
| Live | Today's USGS earthquakes, streamed at runtime | live |
| Connection | Birth -> death arcs from the migration enrichment | pipeline ready |

The frontend keeps a layer registry in `src/data/categories.ts`; a layer is a
JSON file with the same entry shape plus its own category palette, so the globe,
timeline, search, country dossier, identity card and comparison all work for
every layer without changes.

## Validating the data

```bash
npm run validate
```

Checks every committed dataset for duplicate ids, out-of-range coordinates and
missing categories.

