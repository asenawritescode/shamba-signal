# Dashboard reporting and interaction notes

Research checked 15 December 2026. These references informed the prototype's interaction and reporting choices. They are design guidance, not evidence that the current demo contains live or validated data.

## What the references suggest

1. **[Smashing Magazine: From Data To Decisions — UX Strategies For Real-Time Dashboards](https://www.smashingmagazine.com/2025/09/ux-strategies-real-time-dashboards/)** — Make the interface a decision aid: prioritize key signals, use short history/delta context, use restrained motion to call out state changes, show freshness and sync status, and respect reduced-motion preferences.
2. **[Tremor BarChart documentation](https://npm.tremor.so/docs/visualizations/bar-chart)** — Keep charts composed with clear titles, formatted values, tooltips, and explicit click interaction. Tremor is a React/Tailwind library; this repository is plain HTML/JS, so the prototype borrows the chart behavior and visual restraint rather than adding the React dependency.
3. **[Plotly: 5 Dashboard Design Mistakes That Mislead Users](https://plotly.com/blog/dashboard-design-mistakes/)** — Keep comparison, scope, filters, period, and data freshness visible. Ensure every intended panel updates when a filter changes and show stale/error states rather than leaving misleading values.
4. **[UXmatters: From Data to Decisions](https://www.uxmatters.com/mt/archives/2025/08/from-data-to-decisions-ux-best-practices-for-real-time-performance-dashboard-design.php)** — Start with user goals, match chart type to the question, and use progressive disclosure, hover summaries, and filter interactions so the main view stays scannable.
5. **[IBM Cognos: Checklist for Effective Dashboard Design](https://public.dhe.ibm.com/software/data/sw-library/cognos/mobile/C11/book/Checklist_for_effective_dashboard_design.pdf)** — Select measures for the user's question, round sensibly, choose charts that fit the data, sort categorical bars, and use visual hierarchy for urgent information.
6. **[Dashboard Design Patterns (IEEE VIS 2022)](https://kclpure.kcl.ac.uk/ws/portalfiles/portal/389349418/IEEE_VIS_2022_Dashboard_Design_Patterns_AAM.pdf)** — Avoid clutter, align the dashboard to existing workflows, group related charts, keep consistent interaction cues, and provide drill-down without overwhelming users.
7. **[Tableau Visual Analysis Best Practices](https://www.purdue.edu/bicc/documents/tableau/Tableau_Best_Practices_Visual_analysis_guidebook.pdf)** — Use cross-highlighting where it helps explain relationships, label interactive affordances, and organize chained interactions in a predictable order.
8. **[W3C WAI: prefers-reduced-motion technique](https://www.w3.org/WAI/WCAG22/Techniques/css/C39)** — Provide a reduced-motion experience for interaction-triggered animation.

## Applied to Shamba Signal

- County boundaries now have a restrained lift effect on hover and a persistent selected outline/fill after click. The latest visual pass uses a calmer field-desk palette, stronger type hierarchy, a larger map, a compact KPI strip, and a wider insight rail to avoid the crowded/cropped layout seen in the supplied screenshot. On medium and small screens, chat opens as a right-side drawer rather than stealing map width. Once polygons load, the overlapping approximate point markers are removed; they appear only if the boundary service fails. Polygon colors indicate synthetic risk tiers. Clicking a county zooms the map to that region and updates the county panel and chart scope.
- The Baringo ward chart keeps the selected row visibly highlighted and clicking a ward focuses the map on Baringo. Its values are transcribed from the user's screenshot; the meaning of “share” is unknown. Other counties show an explicit no-data state.
- The map and chart use shared selection state. If more data sources are connected, add a visible reporting period, metric definition, source, and “as of” freshness field before treating them as decision reports.
- Hover motion is subtle and removed when the operating system requests reduced motion.

## Limits

The article, references, and Tremor components are not substitutes for testing with farmers or county staff. This prototype is not a real-time system: its climate values remain synthetic, KADIC/KIAMIS is not connected, and the boundary file is loaded from an external CDN. The county selection and chart interaction are demonstrative; chart values must be replaced with a defined, permissioned or public metric before operational use.
