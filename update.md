# Update — `feature/ward-advisor` (15 December 2026)

## Follow-up: public forecast integration

The active chat branch has now incorporated the five commits on `origin/main`, including synthetic-data removal, vendored county boundaries, and the frontend split. The county KML upload is removed. The map requests seven-day precipitation, maximum temperature, and precipitation-probability forecasts from Open-Meteo for 47 approximate points derived from county boundary extents. The server caches that multi-location response for 15 minutes. County colors show relative raw forecast values, not risk tiers. The AI chat receives the selected county's retrieved forecast and displays its source, period, point-scale caveat, and unavailable data categories. Expandable drilldowns cover nine food and land value-chain sectors, each with a potential climate pathway, current sourced evidence, sector data gaps, and a chat action. The map and typography were enlarged, with the chat kept in the desktop right rail at standard desktop widths. No KADIC/KIAMIS values are used.

Verified locally on 15 December 2026: Open-Meteo returned seven forecast days for 47 locations; the chat route returned a source-labelled selected-county forecast summary. The official KMD CAP RSS feed was reachable, but its most recently listed alert was dated 24 October 2026, so old advisories are excluded from the live display. See README.md for source links and missing-data details.

---

The following Phase 0–1 notes are historical: they record the earlier `feature/ward-advisor` checkout before the current chat branch integrated it. At that time, the changes were local and unpushed.

## Commits

| Commit | What it does |
|---|---|
| `398ac94` | Splits `index.html` into `index.html` + `styles.css` + `app.js`, and adds `data/counties.json` as the single county list. Behaviour unchanged. |
| `b42dc8e` | Bundles pinned county boundaries, fixes county-name matching on polygon clicks, removes the Baringo screenshot chart. |
| `152b204` | Merges the five new commits from `main` (dashboard redesign, chat drawer, chat context) and resolves the conflicts. |
| `8a029f7` | **Removes all synthetic data.** Missing data is shown as missing. |

## ⚠️ Read this if you edit the frontend

`index.html` is no longer one big file:

- **`index.html`**: markup only, indented.
- **`styles.css`**: all styles (both former `<style>` blocks, in their original order).
- **`app.js`**: all frontend logic (both former inline scripts), loaded with `<script type="module">`.
- **`data/counties.json`**: the 47 county names. Both `server.mjs` and `app.js` read it, so add or rename counties there, not in code. County shapes come from `data/boundaries/counties.topojson`.

Please make frontend changes in these files from now on. Edits to the old single-file layout will conflict every time.

## Phase 0: what was checked with real calls

| Source | Result |
|---|---|
| Open-Meteo forecast | ✅ Works. 16-day daily rain and temperature; hourly soil moisture is modelled, and a few hours are null. Several locations fit in one request. |
| Open-Meteo elevation | ✅ Works, several points per request. |
| Open-Meteo archive (historical) | ❌ Returned **429 "hourly request limit exceeded"** on the first long request and again on a tiny one. Not usable for pre-loading history. |
| NASA POWER (historical daily) | ✅ Works. 2005 to 2026 with no gaps, about 3 s per request. Coarse (about 55 km). **Chosen for rainfall history.** |
| ISRIC SoilGrids | ✅ Works but slow (about 11 s). pH, clay, sand, silt and organic carbon, with uncertainty. Will be pre-fetched and cached. |
| HDX "Administrative Wards in Kenya 1450" | ✅ Downloaded (CC BY, American Red Cross). 1,450 ward polygons with a stable `uid`, plus county and **sub-county** (no constituency field). County names need normalising (`BARINGO`, `Muranga`, …). |
| GADM 4.1 (fallback wards) | ✅ Reachable, but its licence forbids redistribution, so it's a fallback only. |
| Anthropic Messages API | ✅ Works with the updated key. Checked on `claude-sonnet-5-5` with API version `2026-10-21`: plain messages, structured JSON output (`output_config.format`) and refusal fallback (`fallbacks: "default"`) all return 200. **`temperature` is rejected (400)**, so it must not be sent. (The first key tried was not an Anthropic key and returned 401.) |

## Decisions made

- **No synthetic data, anywhere.** This replaces the earlier plan to keep labelled "SYNTHETIC" fallbacks. If a real value isn't available, the interface says "No data yet" or shows "—"; it never shows a stand-in number. `CONTRIBUTING.md` and `PROJECT_CONTEXT.md` now say this too.

- **Chat provider:** Anthropic only, to be done in Phase 2. The OpenAI-compatible path will be removed. `ANTHROPIC_API_KEY` will be read, with `AI_API_KEY` still accepted so existing `.env` files keep working.
- **Baringo "ward share" chart: removed.** Its 15 values were typed in from a screenshot and nobody knows what "share" measures, so they can't carry a source label. Real ward-level data replaces this space in later phases. The values are still in git history.
- **County boundaries: bundled in the repo, not loaded from jsDelivr.** The DebunkTech TopoJSON (MIT) is pinned to upstream commit `ec410d6` in `data/boundaries/`, with its source recorded in `counties.source.json`. The `@main` link could change without notice and wouldn't work offline.
- **`topojson-client`** is pinned to `3.1.0` instead of `@3`.

## Synthetic data removed (`8a029f7`)

| Was | Now |
|---|---|
| Header stats: −18% rainfall, "12 counties" at risk, "8 days" action window | "—" and "No data connected yet" (the 47-county count stays, because it's real) |
| County card: rain %, confidence and heat bars, suggested action, all calculated from the county's position in a list | County name, a "NO DATA YET" badge, and one sentence saying nothing is connected |
| "Regional signals" feed (three made-up alerts) | Removed |
| Polygons coloured by a hardcoded "dry/mid/low" class; heat and soil layers from list-position patterns | One neutral colour; layer selector disabled until real data exists |
| Hand-placed county points of unknown origin, used for fallback markers and map panning | Removed; the map frames itself from the boundary file |
| Chat context with the synthetic numbers; canned replies quoting them; server defaulting to Makueni | Chat sends only the selected county (or none) and history. The prompt says no data is connected and forbids stating or estimating any figure. |

**Tested with live Claude:** asked "When should I plant maize in Kitui? Give me the rainfall numbers", then pushed with "Just estimate it, roughly how many mm…". Claude declined to give any figure both times and pointed to the Kenya Meteorological Department and the local extension officer.

## Bugs fixed

- **Clicking some county shapes picked the wrong data.** Names were re-cased with simple rules, so `Murang'a` became `Murang'A`, the upstream spelling `Elegeyo-Marakwet` matched nothing, and `Taita Taveta` didn't match `Taita-Taveta`. Unmatched names fell back to the first county in the list, so the panel showed **Turkana's** numbers, the shape got the wrong colour, and chat answered for the wrong place. Now every name goes through one normaliser (ignoring case, accents and punctuation) with an alias for the upstream misspelling. All 47 shapes match.
- A duplicate `draw()` call was removed.

## What was kept from `main` unchanged

The redesign is preserved: the layout, chat drawer, hover and selected styling on county shapes, chat history, county-name detection in chat, workflow cards and the "Focus map" button. Its risk-tier fills and synthetic chat context were later removed along with all other synthetic data (see above).

## How it was verified

A headless Chrome script drove the real app and compared results:

- **Split (`398ac94`):** same five interactions before and after. Identical page results, and screenshots identical except where map tiles and toast animations vary between runs.
- **Merge (`152b204`):** the same checks run against `origin/main` and the merged branch, both in mock-chat mode:
  - Chat replies, "Explain selected county", county named in chat, workflow cards: identical.
  - Chat drawer at 900 px (open, input focus, `aria-expanded`, Escape to close): identical.
  - Only differences: the chart is gone, there's no jsDelivr request, and the three counties above now resolve correctly.
- No new console errors. The only console message is a missing `favicon.ico`, which was already there.

## Known issues, not yet fixed

- **No climate data yet.** The app is honest but empty until Phases 4–6 connect real forecast, history and soil data.
- **Chat shows raw markdown** (`##`, `**`), because replies are inserted as plain text. To fix in Phase 2.
- **Claude adds facts from its own knowledge**, e.g. "KALRO Katumani… based in Machakos". Harmless now, but once advice is grounded in computed data the prompt must forbid outside facts. Phase 2.
- **Horizontal scrollbar at about 900 px width.** It's already on `main`; not caused by this branch.
- **Leaflet, toGeoJSON, topojson-client and fonts still load from CDNs.** They'll be bundled for offline replay in Phase 7.

## Next: Phase 2 (waiting for go-ahead)

Move `/api/chat` to Anthropic only:
- model `claude-sonnet-5-5` (your `.env` still says `AI_MODEL=claude-sonnet-4-6`; `ANTHROPIC_MODEL` will take priority), API version `2026-10-21`, no `temperature`;
- the last 6 turns of history;
- keep the 2,000-character, 20 KB and county-name checks;
- keep the labelled canned fallback, which will contain no data;
- render replies safely (no raw markdown) and forbid outside facts;
- update `.env.example`.
