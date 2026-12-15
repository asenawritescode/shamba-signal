# Shamba Signal

**Shamba Signal** is a one-day hackathon prototype concept for turning climate information into practical agricultural decisions in Kenya. Its current demo presents a Kenya map, county-level sample climate indicators, suggested actions, and a chat-style assistant.

> **Prototype data notice:** Climate indicators are synthetic, not live KADIC/KIAMIS data or verified forecasts. County boundaries are loaded from an openly accessible TopoJSON dataset; illustrative marker points remain as fallback. The chart values are transcribed from the user-provided screenshot, while the meaning of “share” is unverified.

## Run locally

The frontend and chat API run together in one Node.js server (Node 18 or newer; no package installation required). At narrower widths, Ask Shamba opens in a right-side drawer so the map and county insights keep their working width:

```sh
npm start
```

Open [http://localhost:8000](http://localhost:8000). Set `PORT` to use another port. OpenStreetMap tiles and CDN-hosted Leaflet assets need internet access.

### Enable the AI chat workflow

Without credentials, chat uses a local mock workflow and labels replies accordingly. To connect an OpenAI-compatible chat completion API, set `AI_PROVIDER=openai-compatible`; for Claude, set `AI_PROVIDER=anthropic`. In either case, copy `.env.example` to `.env` and configure `AI_API_KEY` and `AI_MODEL`. Claude defaults to `claude-sonnet-4-6` and Anthropic's Messages API; OpenAI-compatible defaults to `gpt-4o-mini` and Chat Completions. `AI_BASE_URL` can override the provider endpoint. Keep `.env` private; it is ignored by Git. If the provider is unavailable, the server falls back to mock replies.

The backend passes the selected county, active map layer, displayed demo indicators, provenance status, and recent conversation turns. Replies should separate the displayed signal from what it may imply and what to verify next. The assistant is instructed that map indicators are synthetic, must not claim KADIC access, and must not present answers as verified agronomic advice. Mock responses use the same selected context, and provider failures are labeled when they fall back to mock mode. This is a prototype workflow, not a validated advisory service.

### Mkulima Gemma advisory endpoint

`POST /api/advice` returns structured, farmer-ready advice (urgency, water budget, action steps costed in KES, a short voice script for text-to-speech, market timing tip, and safety notice). The system prompt lives in [prompts/mkulima-gemma.md](prompts/mkulima-gemma.md) and requires strict JSON output.

```sh
curl -s localhost:8000/api/advice -H 'content-type: application/json' \
  -d '{"county":"Garissa","language":"sw","rainfall_mm":5,"max_temp_c":38,"soil_moisture":"dry","focus":"goats and sorghum"}'
```

Fields: `county` (required), `language` (`en`, `sw`, `ki_kam`, `so`), `rainfall_mm`, `max_temp_c`, `soil_moisture`, `focus`. The server validates the model's JSON and falls back to a clearly labelled mock response (`mode: "mock"`) if no API key is set or the output is malformed. Weather values are whatever the caller supplies; the prompt forbids inventing numbers or prices.

## What is in the demo

- Interactive OpenStreetMap view centered on Kenya, with prebuilt county polygon boundaries, hover lift, and a persistent selected-region state. Clicking a region zooms to it and updates the county panel and ward chart scope. Risk-tier fills use synthetic demo categories; approximate markers remain only as a fallback if the boundary service is unavailable.
- Sample rainfall, heat-stress, and soil-moisture display layers.
- County summary panel with a sample risk signal and suggested action.
- Chat UI connected to the local `/api/chat` workflow, with example questions.
- Optional KML file upload to display additional KML features on the map.
- Interactive Baringo ward-share ranking transcribed from the supplied screenshot; selecting a bar focuses the map. Other counties show a no-data state until sourced ward metrics are available. The metric definition is unverified.

The county polygon layer is fetched from the [DebunkTech Kenya map dataset](https://github.com/DebunkTech/kenya-map) through jsDelivr at runtime. The ward chart values come from the user-provided screenshot, not a live dashboard connection; the underlying meaning of “share” is unknown. Climate indicators remain synthetic.

## Project context

See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for the shared Fixathon brief, data provenance rules, assumptions, risks, and suggested next steps for contributors. See [CONTRIBUTING.md](CONTRIBUTING.md) for the feature-branch and pull-request workflow. See [DASHBOARD_UX_NOTES.md](DASHBOARD_UX_NOTES.md) for design references and applied interaction patterns.

## Data and attribution

- **KADIC/KIAMIS:** No direct dashboard access or live data is used by this prototype. The dashboard is authorization-restricted.
- **County indicators:** Synthetic demo values created for interface demonstration.
- **Map tiles:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- **County polygons:** [DebunkTech/kenya-map](https://github.com/DebunkTech/kenya-map), loaded from its county TopoJSON; check the upstream source/license before production use.
- **Libraries:** Leaflet and togeojson are loaded from public CDNs.

Before using real data, document the source, license, date range, geographic resolution, and any transformation. Obtain authorization and appropriate consent for nonpublic or farmer-level data.

## Current scope and limitations

This is a hackathon prototype, not a production decision service. It has no live weather feed, verified climate observations, user accounts, persistence, or agronomic validation. The county boundary layer is loaded from a third-party hosted file. County-level information can hide important farm-level differences. Treat any recommendations as interface examples only.

## Suggested next steps

1. Agree on a single target user, county, crop, and decision for the Fixathon demo.
2. Select a suitable public weather source and record its coverage and license, or retain clearly labeled synthetic data.
3. Pin and verify the county boundary dataset source, version, and license; consider bundling the boundary file for dependable demos.
4. Replace canned responses with transparent, source-grounded decision logic and show dates and uncertainty.
5. Validate recommendations with local agricultural experts and intended users before presenting them as actionable advice.
