# Shamba Signal — Project Context for Contributors

This document carries the shared project brief and data caveats forward for teammates, reviewers, and future contributors. Keep it current as the prototype changes.

## Fixathon brief

Shamba Signal is being explored for the Norrsken Fixathon Food & Climate track. The track focuses on how changing rainfall patterns, rising temperatures, and extreme weather disrupt agriculture and food systems. The goal is a one-day-scoped prototype that turns data into a clear decision for a farmer, county officer, NGO, or agribusiness.

The current one-day prototype displays public weather forecasts at approximate county representative points and helps users inspect those values through map-linked chat. It does not produce validated farming recommendations.

## Shared KADIC/KIAMIS context

- KADIC means Kenya Agricultural Digital Information Centre. It is intended as a core repository and coordination point for agricultural data from state agencies, with interoperability across systems.
- KADIC's dashboard at <https://dashboard.kadic.co.ke/> is not publicly accessible without authorization. This team has not accessed it and must not claim to use its live data.
- KADIC/KIAMIS-related data may include farmer registry profiles; crop and livestock records; location and ward-level data; soil health and agronomic advisories; subsidized input tracking; livestock traceability through ANITRAC; and multi-agency climate, production, and market feeds. These are contextual possibilities, not a confirmed inventory of fields available to this project.
- KIAMIS reportedly hosts approximately 7.1 million registered farmers. This is contextual information, not a count independently checked or queried for this prototype.

## Climate and food-security framing

The Fixathon background cites the UNU article by Tshilidzi Marwala, “Artificial Intelligence Can Transform Global Food Security and Climate Action,” published 1 July 2024: <https://unu.edu/article/artificial-intelligence-can-transform-global-food-security-and-climate-action>.

The brief highlights rising global food insecurity, smallholder farmers' exposure to climate hazards, and agrifood's contribution to human-caused greenhouse gas emissions. It identifies potential AI uses in soil and water information, weather trends, pest management, remote sensing, land-use and crop suitability, supply chains, market insights, and climate-shock preparedness. It also emphasizes partnerships, governance, responsible AI, and Global South-focused development. Treat figures from the article as cited background; verify them from the article before reusing them in external materials.

## Data provenance rules

Every dataset and UI value must be identified as one of:

1. **Public data:** Cite the exact publisher/source, dataset or endpoint, license, retrieval date, period covered, geographic resolution, and any transformations. “Public” does not mean validated for a specific farm decision.
2. **Synthetic/mock data: not used.** The team decided (15 December 2026) to show no synthetic or placeholder values anywhere. Where real data is missing, the interface says so instead of showing a stand-in value.
3. **Assumed KADIC-style schema:** A proposed field model based on the shared context. Label it as an assumption; do not imply that KADIC actually exposes that field or that the team has permission to access it.
4. **User-provided authorized data:** Record who supplied it, permitted uses, consent/privacy constraints, and whether it can be shared or committed. Do not commit personal farmer data or credentials.

Never invent live KADIC data, claim dashboard access, or imply that KIAMIS records have been imported. Keep attribution and provenance close to maps, charts, recommendations, and screenshots.

## Current implementation

The repository currently contains a static frontend and a small Node.js server:

- Leaflet map with OpenStreetMap basemap centered on Kenya.
- County polygons come from the DebunkTech Kenya map TopoJSON (MIT), pinned to commit `ec410d6` and vendored in `data/boundaries/`. This boundary source is not KADIC data.
- Public seven-day daily precipitation, maximum temperature and precipitation probability from Open-Meteo. The server sends one multi-location request for 47 approximate points derived from county boundary extents and caches it for 15 minutes.
- County fills visualize relative raw forecast values, not categorical risk. Selected-county cards display values, dates, source and spatial-resolution caveat.
- Expandable value-chain drilldowns cover crops/horticulture, livestock/pastoralism, fisheries/aquaculture, beekeeping, forestry/agroforestry, irrigation/water, post-harvest/logistics, food processing, and markets/inputs. Each separates a potential exposure pathway from measured evidence, lists missing sector data, and links to chat.
- The landing page is `/`; the current map/chat dashboard is `/dashboard.html`; `/sources.html` documents connected, unintegrated, and unavailable data.
- County summary cards and a region-aware chat connected to `/api/chat`. With `AI_API_KEY`, the server supports OpenAI-compatible Chat Completions (`AI_PROVIDER=openai-compatible`) or Anthropic Claude Messages (`AI_PROVIDER=anthropic`); without credentials, local replies summarize only the fetched forecast.
- Chat follows a county named by the user, passes only the selected county's forecast, and identifies Open-Meteo as its source. It must not claim KADIC/KIAMIS access or present output as verified agronomic guidance.
- Chat guardrails live in `prompts/shamba-signal.md`: no individual profiling or targeting, no consequential agricultural/financial/eligibility decisions from this forecast, and only low-risk verification prompts.
- No soil, official KMD observations or warnings, historical county rainfall, farm-level records, markets, or crop/livestock data are integrated.

Run the combined frontend/API with `npm start` (Node 18+). Copy `.env.example` to `.env` to configure an AI provider; `.env` is gitignored. External network access is required for Open-Meteo, OSM tiles, Leaflet libraries loaded through CDNs, and any configured hosted model API. County polygons use subtle hover emphasis and persistent selected styling; clicking a county zooms to that geography and updates the county panel and chat context. See `DASHBOARD_UX_NOTES.md` for research references and applied patterns. The prototype is for demonstration, not operational agricultural advice.

## Assumptions and unresolved questions

- Which county and crop should the demo serve?
- Who is the primary user: farmer, county officer, NGO, or agribusiness?
- What specific decision is in scope (for example, plant now/wait, prioritize drought support, or plan input delivery)?
- Is Open-Meteo's forecast resolution suitable for the selected decision, or should the team request official KMD data?
- Which open county-boundary dataset and license should be used? Are ward boundaries needed?
- How should uncertainty, stale data, missing observations, and conflicting advisories be shown?
- What local validation and language/accessibility needs apply?

## Risks to manage

- Coarse county averages can mislead at farm scale because rainfall, soil, elevation, irrigation, and microclimates vary locally.
- Forecast uncertainty and missing or outdated observations can create false confidence.
- Missing data must stay visibly missing; a stand-in value could be mistaken for a measurement.
- Farmer-level location, identity, production, and household data can expose people to privacy and misuse risks; use data minimization, authorization, consent, and safeguards.
- Recommendations can be inaccessible or impractical due to language, connectivity, inputs, labor, cash, or local practices.
- A technically plausible score is not validated agronomic guidance; involve local agricultural experts and users before making real recommendations.

## One-day prototype guidance

Keep the scope to one user, one county or small area, one crop, and one decision. Prefer a transparent rules-based risk explanation over an unvalidated complex model. Display the source, time period, spatial scale, and uncertainty for every external signal. Keep an offline/mock fallback for the demo, clearly labeled. Do not add sensitive farmer-level records unless there is explicit authorization and an appropriate privacy basis.

## Reference links

- KADIC dashboard (authorization required): <https://dashboard.kadic.co.ke/>
- UNU article: <https://unu.edu/article/artificial-intelligence-can-transform-global-food-security-and-climate-action>
- OpenStreetMap attribution: <https://www.openstreetmap.org/copyright>
- Current prototype overview: [README.md](README.md)
