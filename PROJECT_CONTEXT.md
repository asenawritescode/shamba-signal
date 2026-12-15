# Shamba Signal — Project Context for Contributors

This document carries the shared project brief and data caveats forward for teammates, reviewers, and future contributors. Keep it current as the prototype changes.

## Fixathon brief

Shamba Signal is being explored for the Norrsken Fixathon Food & Climate track. The track focuses on how changing rainfall patterns, rising temperatures, and extreme weather disrupt agriculture and food systems. The goal is a one-day-scoped prototype that turns data into a clear decision for a farmer, county officer, NGO, or agribusiness.

The initial concept is a climate-aware planting decision: present local conditions, explain a risk signal, and suggest a next action. The current UI is a mock and does not yet produce a validated farming recommendation.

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
2. **Synthetic/mock data:** Label plainly in the interface, documentation, and demo narrative. Do not present it as measured, forecast, official, or KADIC data.
3. **Assumed KADIC-style schema:** A proposed field model based on the shared context. Label it as an assumption; do not imply that KADIC actually exposes that field or that the team has permission to access it.
4. **User-provided authorized data:** Record who supplied it, permitted uses, consent/privacy constraints, and whether it can be shared or committed. Do not commit personal farmer data or credentials.

Never invent live KADIC data, claim dashboard access, or imply that KIAMIS records have been imported. Keep attribution and provenance close to maps, charts, recommendations, and screenshots.

## Current implementation

The repository currently contains a static frontend and a small Node.js server:

- Leaflet map with OpenStreetMap basemap centered on Kenya.
- Prebuilt county polygons are fetched at runtime from the DebunkTech Kenya map TopoJSON on jsDelivr; approximate county markers remain as fallback if the external boundary asset fails. This boundary source is not KADIC data.
- Synthetic rainfall, heat, soil-moisture, risk, confidence, and planting-action values.
- County summary cards and a chat panel connected to the local `/api/chat` endpoint. With `AI_API_KEY`, the server supports OpenAI-compatible Chat Completions (`AI_PROVIDER=openai-compatible`) or Anthropic Claude Messages (`AI_PROVIDER=anthropic`); without credentials it returns clearly labeled canned mock replies.
- The backend prompt tells the model that climate indicators are synthetic, KADIC is not connected, and advice must not be represented as verified agronomic guidance. Provider errors fall back to mock responses.
- Chat requests include the selected county, active map layer, displayed sample indicators, and the latest four user/assistant turns. Responses label the synthetic sample context; provider failures are identified when falling back to mock responses.
- KML upload control for rendering additional user-supplied KML features.

Run the combined frontend/API with `npm start` (Node 18+). Copy `.env.example` to `.env` to configure an AI provider; `.env` is gitignored. The Baringo ward ranking is interactive and uses values transcribed from the user-provided screenshot; the meaning of “share” is unknown, and no other county values are supplied. External network access is required for OSM tiles, Leaflet/TopoJSON assets loaded through CDNs, the boundary file, and any configured hosted model API. County polygons use subtle hover emphasis and persistent selected styling; clicking a county zooms to that geography and updates county/chart scope. The chart highlights selected rows and focuses the map on Baringo for its screenshot-derived values. See `DASHBOARD_UX_NOTES.md` for research references and applied patterns. The prototype is for demonstration, not operational agricultural advice.

## Assumptions and unresolved questions

- Which county and crop should the demo serve?
- Who is the primary user: farmer, county officer, NGO, or agribusiness?
- What specific decision is in scope (for example, plant now/wait, prioritize drought support, or plan input delivery)?
- Which public weather/climate source is suitable for Kenya at the needed spatial and temporal resolution?
- Which open county-boundary dataset and license should be used? Are ward boundaries needed?
- How should uncertainty, stale data, missing observations, and conflicting advisories be shown?
- What local validation and language/accessibility needs apply?

## Risks to manage

- Coarse county averages can mislead at farm scale because rainfall, soil, elevation, irrigation, and microclimates vary locally.
- Forecast uncertainty and missing or outdated observations can create false confidence.
- Synthetic examples may be mistaken for real measurements unless labels remain visible.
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
