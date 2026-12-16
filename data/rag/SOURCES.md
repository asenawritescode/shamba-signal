# Farming guidance library

The chat retrieves page-referenced passages from the two PDFs in `documents/`. The files are included here with their stated reuse conditions. This is a small, non-commercial prototype library, not a comprehensive or locally validated agronomy service.

## Indexed documents

| Document | Coverage | Stated licence and use |
| --- | --- | --- |
| [Agroecological vegetable production: A field manual for Kenya](https://worldveg.org/wp-content/uploads/2024/06/24-1077_Agroecology-Kenya_compressed-82.pdf), World Vegetable Center, 2024 | Vegetable production, soil and water practices, seedling management, agroecological pest management | CC BY-SA 3.0. Attribute the manual and share adaptations under the same licence. |
| [Climate Risk Management in Agricultural and Livestock Extension – Kenya Reference Guide](https://cgspace.cgiar.org/server/api/core/bitstreams/961a06d2-d738-4be3-bc92-3be7646eab2c/content), AICCRA, 2025 | Communicating and managing climate risk in crop and livestock extension | The PDF states CC BY-NC-SA 4.0. Attribution and ShareAlike apply; commercial use is not covered. The PDF also says the material has not been peer reviewed. |

The AICCRA PDF's own licence notice is followed here. A catalogue entry has shown a different licence, so verify permission with the publisher before changing these terms or using this material commercially. The AICCRA restriction means this bundled library is not cleared for commercial deployment as-is.

## Retrieval and response limits

- `npm run build:rag` extracts text with the system `pdftotext` program and writes `index.json`. Each passage retains its PDF page number. No model is trained on these files.
- At chat time, a lightweight lexical ranking selects up to four passages. It is keyword retrieval, not a comprehensive semantic search system; an empty result means the app did not find a match, not that no guidance exists.
- Matching excerpts are shown in the chat evidence card with the PDF page, full citation, and source link so users can inspect the text supporting an answer.
- Retrieved text is provided to the configured AI provider alongside the question. Practice answers must cite `[G#]` passages and may only make claims supported by them. If no matching passage exists, the assistant should say that plainly and avoid guessing.
- The manuals provide general information. They do not know a farmer's crop variety, planting date, field conditions, animal health, or local extension advice. The assistant must not turn general passages into a farm-specific prescription or supply pesticide, fertiliser, or veterinary dosages.
- Retrieval is primarily English. The source passages are not translated or locally reviewed; local-language responses can lose source alignment and need native-speaker review before field use.

## Sources not bundled

These documents are publicly reachable, but no suitable machine-readable reuse permission was identified for storing their contents in this index. They are not copied or indexed:

- [KALRO Good Agricultural Practices / TIMPs manuals](https://keep.kalro.org/): TIMPs PDFs state prior written permission is required to reproduce or store content in database systems.
- [MoALD Agriculture Extension Manual (2025)](https://fsrp.go.ke/sites/default/files/2025-08/Agriculture%20Extension%20Manual%20v1%20final.pdf): public download; database/RAG reuse permission was not identified.
- [KMD county forecasts and advisories](https://meteo.go.ke/our-products/county-forecasts/): official source linked for users to verify live local conditions; no documented API/reuse permission for storing bulletin contents was identified.

Recheck publisher licences before redistribution or deployment. Remove any source and rebuild the index if its permission is withdrawn.
