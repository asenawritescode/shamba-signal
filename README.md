# Shamba Signal

**Shamba Signal** is a one-day hackathon prototype for turning public climate and soil data into practical planting guidance for Kenyan smallholder farmers. It currently shows a Kenya county map and an assistant; real climate and soil data are being connected on the `feature/ward-advisor` branch.

> **Data notice:** The app shows **no synthetic or placeholder data**. No climate, soil or forecast data is connected yet, so the map shows county outlines only and the county panel says “No data yet”. County boundaries come from a third-party TopoJSON file bundled with the app (see below). This is not KADIC/KIAMIS data.

## Run locally

The frontend and chat API run together in one Node.js server (Node 18 or newer; no package installation required). At narrower widths, Ask Shamba opens in a right-side drawer so the map and county insights keep their working width:

```sh
npm start
```

Open [http://localhost:8000](http://localhost:8000). Set `PORT` to use another port. OpenStreetMap tiles and CDN-hosted Leaflet assets need internet access.

### Enable the AI chat workflow

Without credentials, chat uses a local mock workflow and labels replies accordingly. To connect an OpenAI-compatible chat completion API, set `AI_PROVIDER=openai-compatible`; for Claude, set `AI_PROVIDER=anthropic`. In either case, copy `.env.example` to `.env` and configure `AI_API_KEY` and `AI_MODEL`. Claude defaults to `claude-sonnet-4-6` and Anthropic's Messages API; OpenAI-compatible defaults to `gpt-4o-mini` and Chat Completions. `AI_BASE_URL` can override the provider endpoint. Keep `.env` private; it is ignored by Git. If the provider is unavailable, the server falls back to mock replies.

The backend passes the selected county and recent conversation turns. The assistant is told that no climate data is connected and must not state or estimate any values, claim KADIC/KIAMIS access, or present answers as verified agronomic advice. Without credentials, or if the provider fails, a labelled canned reply says the same. This is a prototype workflow, not a validated advisory service.

## What is in the demo

- Interactive OpenStreetMap view of Kenya with county outlines, hover emphasis and a persistent selected county. Clicking a county zooms to it and updates the county panel.
- A layer selector (rainfall, heat stress, soil moisture), disabled until real data is connected.
- County panel that states plainly when no data is available for the selected county.
- Chat UI connected to the local `/api/chat` workflow, with example questions.
- Optional KML file upload to display additional KML features on the map.

The county polygon layer is the [DebunkTech Kenya map dataset](https://github.com/DebunkTech/kenya-map), pinned at commit `ec410d6`, MIT licence, vendored in `data/boundaries/` (provenance in `counties.source.json`).

## Project context

See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for the shared Fixathon brief, data provenance rules, assumptions, risks, and suggested next steps for contributors. See [CONTRIBUTING.md](CONTRIBUTING.md) for the feature-branch and pull-request workflow. See [DASHBOARD_UX_NOTES.md](DASHBOARD_UX_NOTES.md) for design references and applied interaction patterns.

## Data and attribution

- **KADIC/KIAMIS:** No direct dashboard access or live data is used by this prototype. The dashboard is authorization-restricted.
- **County indicators:** None yet. No synthetic or placeholder values are used.
- **Map tiles:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- **County polygons:** [DebunkTech/kenya-map](https://github.com/DebunkTech/kenya-map), pinned at commit `ec410d6`, MIT licence, vendored in `data/boundaries/` (provenance in `counties.source.json`). Not an official KNBS/IEBC release.
- **Libraries:** Leaflet and togeojson are loaded from public CDNs.

Before using real data, document the source, license, date range, geographic resolution, and any transformation. Obtain authorization and appropriate consent for nonpublic or farmer-level data.

## Current scope and limitations

This is a hackathon prototype, not a production decision service. It has no live weather feed, verified climate observations, user accounts, persistence, or agronomic validation. The county boundary layer is a third-party file, not an official release. County-level information can hide important farm-level differences. Treat any recommendations as interface examples only.

## Suggested next steps

1. Agree on a single target user, county, crop, and decision for the Fixathon demo.
2. Connect public weather and soil sources and record their coverage and licence (in progress on `feature/ward-advisor`).
3. Verify the bundled county boundary file against an official source before production use.
4. Replace canned responses with transparent, source-grounded decision logic and show dates and uncertainty.
5. Validate recommendations with local agricultural experts and intended users before presenting them as actionable advice.
