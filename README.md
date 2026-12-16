# Shamba Signal

**Shamba Signal** is a one-day hackathon prototype for exploring climate signals relevant to Kenyan food systems. It combines interactive county boundaries, a public weather forecast, and a region-aware AI chat that states its sources and limitations.

> **Data notice:** The app uses a public Open-Meteo model forecast for approximate county bounding-box centre points. These are not county averages, observations, or farm measurements. No KADIC/KIAMIS data is connected; the dashboard is authorization-restricted. No synthetic climate indicators are shown.

## Run locally

Requires Node.js 18 or newer; no package installation is needed.

```sh
npm start
```

Open [http://localhost:8000](http://localhost:8000) for the landing page, [/dashboard.html](http://localhost:8000/dashboard.html) for the county map and chat, and [/sources.html](http://localhost:8000/sources.html) for source provenance and data gaps. Set `PORT` to choose another port. The basemap, forecast feed and Leaflet assets require internet access.

Open [/pitch-deck.html](http://localhost:8000/pitch-deck.html) for the short pitch slides. Use the arrow keys to move between slides; browser print can save them as a PDF.

### Deploy with Docker / Dokploy

Deploy this repository as a Docker application in Dokploy. It builds from the included `Dockerfile` and listens on port `8000` (set the service's container port to `8000`). Configure `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, and optionally `AI_BASE_URL` in Dokploy's runtime environment settings. Do not add secrets to the Dockerfile or commit a `.env` file; `.dockerignore` excludes `.env` files from the image build context. Chat continues to use its local source-grounded fallback when no AI key is configured. The `/api/health` endpoint is available for health checks.

GitHub Actions can build and push `smitdockerhub/shamba-signal` to Docker Hub on pushes to `main`, version tags (`v*.*.*`), or manual workflow runs. Add repository secrets named `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (a Docker Hub access token with write access). Pushes to `main` publish `latest` and a commit SHA tag; version tags publish version and major/minor tags. The workflow is in `.github/workflows/docker-publish.yml`.

### Enable the AI chat workflow

Without credentials, chat uses a local reply based on the forecast data and identifies the source. To use an OpenAI-compatible API, set `AI_PROVIDER=openai-compatible`; for Claude, set `AI_PROVIDER=anthropic`. Copy `.env.example` to `.env` and configure `AI_API_KEY` and `AI_MODEL`. Claude defaults to `claude-sonnet-4-6` and Anthropic's Messages API; OpenAI-compatible defaults to `gpt-4o-mini` and Chat Completions. `AI_BASE_URL` can override the provider endpoint. Set `AI_PROVIDER=mock` to exercise the local response path. Keep `.env` private; it is ignored by Git. Provider failures fall back to source-grounded local responses.

## What the demo does

- Shows interactive OpenStreetMap tiles and bundled county polygons; selecting a county updates the map, forecast summary, and chat context.
- Fetches a seven-day precipitation and maximum-temperature forecast from Open-Meteo for all 47 approximate county bounding-box centre points in one request. Values come from the public API and are cached on the server for 15 minutes.
- Colors counties by the selected raw forecast measure, scaled across the returned locations. The colors are relative and are not risk categories.
- Adds a chat workflow card showing the selected county, forecast values and dates, data source, and a verification-first next step. Mentioning one county in chat moves the map to it.
- Grounds farming-practice answers in page-referenced passages from a small local guide library. Replies show linked source titles, PDF pages, citations and reuse terms. The current library is primarily English and its AICCRA source is non-commercial; read [data/rag/SOURCES.md](data/rag/SOURCES.md) before using or redistributing it.
- Adds expandable drilldowns for crops/horticulture, livestock/pastoralism, fisheries/aquaculture, beekeeping, forestry/agroforestry, irrigation/water, post-harvest/logistics, food processing, and markets/inputs. Each explains a possible climate exposure pathway, shows the selected forecast, lists sector data gaps, and offers a button to ask the county-aware chat. These are monitoring prompts, not measured impacts.
- Provides a landing page and a dedicated data-source page that separates connected feeds, found-but-not-integrated sources, and unavailable data.
- Keeps the assistant limited to weather context and verification prompts. It must not turn the forecast into planting, livestock treatment, market, eligibility, credit, insurance, enforcement or individual allocation decisions.
- Lets users request AI chat replies in English, Kiswahili, Gĩkũyũ, Dholuo, Kalenjin, or Kikamba. A configured AI provider is required for local-language replies; offline and provider-error fallbacks remain in English. Model-generated translations have not been reviewed by fluent speakers, and the appropriate Kalenjin variety still needs local validation.

## Data sources and gaps

- **Weather:** [Open-Meteo Forecast API](https://open-meteo.com/en/docs), daily precipitation sum, maximum temperature, and precipitation probability, seven forecast days, Africa/Nairobi timezone. It is model output and does not provide a verified county average.
- **County boundaries:** [DebunkTech/kenya-map](https://github.com/DebunkTech/kenya-map), pinned at commit `ec410d6`, MIT licence, vendored in `data/boundaries/` (provenance in `counties.source.json`). This is a third-party map dataset, not an official KNBS/IEBC release.
- **Basemap:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- **KADIC/KIAMIS:** No direct access or data is used. The dashboard is authorization-restricted.
- **Not connected:** Official KMD gridded/station observations, county or ward rainfall history, modelled soil-moisture variables, crop/livestock registries, farm-level location, markets, and input distribution data. Open-Meteo exposes modelled soil-moisture fields, but they are not integrated or validated for local advisory use. KMD's public [Climate Data Management](https://meteo.go.ke/Services/climate-data-management/) page describes Maprooms with county/ward climate products, while the [State of the Climate report](https://meteo.go.ke/documents/3009/State_of_the_Climate_Report_2025.pdf) says climate-data requests go through eCitizen. We have not found a documented anonymous API for integrating Maproom values into this app.
- **KMD warnings:** The official [CAP RSS feed](https://meteo.go.ke/api/cap/rss.xml) is reachable, but its newest published items when checked on 15 Dec 2026 were dated 24 Oct 2026. We did not present those expired advisories as current warnings.

Open-Meteo's free API has non-commercial use limits and requires attribution. Review [its pricing and usage terms](https://open-meteo.com/en/pricing) before public or commercial deployment. This demo currently requests a single multi-location forecast, cached for 15 minutes.

## Limitations

The approximate centre of a county's bounding box may fall outside the county polygon and cannot describe all locations inside that county. Forecasts are not observed rainfall or climate trends. The AI can explain only the selected county's returned forecast; it cannot provide verified planting advice, soil conditions, market intelligence, or farmer-specific recommendations. Confirm weather and agricultural decisions with Kenya Meteorological Department and local extension services.

Farming guidance retrieval uses lexical matching against two manuals, not a complete or locally validated knowledge base. It may miss relevant passages. Practice answers must cite retrieved pages; when no relevant passage is found, the assistant should say so instead of guessing. The bundled AICCRA guide is CC BY-NC-SA 4.0, so the library is not cleared for commercial deployment as-is. See [the source and licensing notes](data/rag/SOURCES.md). To rebuild the page-indexed passages after changing documents, run `npm run build:rag` (requires `pdftotext`).

See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for shared Fixathon context and provenance rules, [CONTRIBUTING.md](CONTRIBUTING.md) for feature branches and pull requests, and [DASHBOARD_UX_NOTES.md](DASHBOARD_UX_NOTES.md) for applied dashboard interaction patterns.
