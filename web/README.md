# Coding Agent Pareto — interactive model explorer

Live: https://coding-agent-pareto.christorng.idv.tw/  
Source: https://github.com/ChrisTorng/coding-agent-pareto

## Interface

- First choose **GitHub Copilot**, **Kiro**, or **Claude Code**. Each platform has a separately verified model catalog and benchmark snapshots. Platforms do not share pricing.
- Select companies and child models; a partially selected company has an indeterminate checkbox. **All models selected** is the default. **Exclude China** filters by company country, not model name.
- Select any benchmark or historical snapshot available for the platform. A missing score remains a catalog entry, never an invented plotted point.
- Large single interactive SVG graph: X minimum/maximum selectors below the axis, Y minimum/maximum selectors beside the axis, numeric fields, Pareto frontier, SVG hover/focus details, score/price clipping, reset axes.
- Fullscreen keeps benchmark selector, platform selector, axis controls and exports available. Export the current view as **PNG/SVG/CSV** or download the **original approved two-panel PNG/SVG** on the four Copilot benchmarks.
- Official promotional rates/expiration are surfaced for Copilot, model-level Kiro credit multipliers for Kiro, and official Claude API pricing for Claude Code where available. Benchmark task costs remain benchmark estimates, not transformed into made-up cross-platform prices.
- Light/dark mode styles align the chart with the surrounding page, including Dark Reader detection.

## Sources and matching

- GitHub Copilot supported models: https://docs.github.com/en/copilot/reference/ai-models/supported-models
- GitHub Copilot prices and promotions: https://docs.github.com/en/copilot/reference/copilot-billing/models-and-pricing
- Copilot Fusion: https://docs.github.com/en/copilot/concepts/models/copilot-fusion
- Kiro models: https://kiro.dev/docs/models/available-models/
- Kiro billing: https://kiro.dev/pricing/
- Claude Code available model aliases: https://code.claude.com/docs/en/model-config
- Claude API pricing: https://platform.claude.com/docs/en/about-claude/pricing

Model availability is explicitly limited to the declared platform. Archived model versions remain cataloged when the underlying benchmark is historical. Some current model releases lack an AA score and consequently appear only in the catalog. The build uses pinned inputs: there is no invented live score or dynamic price scraping.

## Build and deployment

`python copilot_pareto/run_four_charts_2026-11-18.py && python web/build_site.py && python scripts/check_site.py`

Optional local browser smoke test: `python scripts/browser_smoke.py` (requires Playwright and Chromium).

`publish-site.yml` produces all four preserved Python/Matplotlib static white, English, two-panel charts plus the interactive site, and publishes `web/data.json` and `web/charts/` in this public repository. Every successful run also uploads a GitHub Actions Artifact. GitHub Pages is the target production host. The Pages deployment is required (a skipped or unsuccessful deployment must not be reported as a successful site release). The generated repository assets and reproducible artifact remain available for the migration fallback.

### GitHub Pages cutover

1. In [Settings → Pages](https://github.com/ChrisTorng/coding-agent-pareto/settings/pages), set Build and deployment → Source to **GitHub Actions**.
2. Run [Publish Interactive Pareto Website](https://github.com/ChrisTorng/coding-agent-pareto/actions/workflows/publish-site.yml). Verify the build and deploy jobs both succeed and the initial Pages site at https://christorng.github.io/coding-agent-pareto/ loads its HTML, JavaScript, CSS, data.json and chart images.
3. In Settings → Pages, save Custom domain `coding-agent-pareto.christorng.idv.tw` (verify domain ownership in account settings if necessary). No CNAME file is required for an Actions deployment.
4. In Cloudflare, detach only the matching Worker Custom Domain (the automatically managed DNS record is read-only). Immediately create a DNS-only CNAME `coding-agent-pareto` → `christorng.github.io` in the `christorng.idv.tw` zone. Do not change the apex domain or other sites. Keep the Worker script for rollback until HTTPS and all site resources are verified.
5. Confirm the Pages DNS check, enable Enforce HTTPS, and verify the existing production URL, data freshness, chart rendering and downloads. Remove the obsolete Worker only after the successful cutover; until then the previous Worker remains the production fallback.

The monitor's source collection, snapshots and publishing trigger remain unchanged; edits to `monitor/**` now also trigger the site workflow. No Cloudflare token or runtime API is needed for routine Pages deployment.

## 2026-11-18 interactive controls and source provenance

- Default company rows are collapsed; **Expand all / Collapse all** work at the vendor level, and a partial parent checkbox remains indeterminate.
- Sidebar width, hidden state and scroll position are saved in browser `localStorage` under `coding-agent-pareto.sidebar.v1`. Drag the separator or use arrow keys; restore the sidebar using **Show model filters**.
- **Benchmark** and **Snapshot** are separate selections. Snapshot options show index version and historical capture date, such as `v2.1 (2026-11-18)`. Different benchmarks have independent scores.
- X axis can be **linear** (comparing absolute cost) or **logarithmic** (spreading low-cost points); X and Y ranges use one visual track per axis with two independently movable end handles plus precise numeric bound inputs.
- **Benchmark sources** link original methodology, leaderboard or comparison pages and downloadable versioned repository CSV/JSON; **Pricing sources** link the selected platform's official docs and saved price CSV when available. The source URLs are not real-time feeds.
- **Freshness limitation:** the GHA render/deploy pipeline reads the *reviewed frozen* repository snapshots. It does **not** automatically discover every new benchmark, model, token rate, promotion or deadline. Provider documentation changes structure, availability varies by plan/region, and benchmarks often lack stable export APIs. Future automation may fetch official pages and flag diffs, but promotion/price changes need verification (human or assisted) before acceptance to avoid silent incorrect graphs.
- Keep original four approved Matplotlib charts unchanged; the website is an additional interactive view.

## Browser preferences and shareable views (2026-11-18 update)

- Fullscreen contains **only** the plot, coding-agent/benchmark/snapshot selectors, cost-scale and point-label toggles, and X/Y range controls. Promotion terms, cost/benchmark references, and download tools are in the final **Data sources, promotions & downloads** section outside the fullscreen container.
- The X/Y axes use compact tick formatting (1 decimal for score if necessary, 2 decimals for USD at ordinary benchmark prices, up to 3 for very small prices). Log scale begins near the cheapest measured point instead of tenfold below it, with human-readable 1/2/5 logarithmic ticks.
- Shareable query parameters: `agent`, `benchmark`, `snapshot`, `scale`, `labels`, `xmin`, `xmax`, `ymin`, `ymax`. The view is restored on reload or when opening a copied link.
- Provider/model checkbox exclusions are stored per agent in `localStorage` (`coding-agent-pareto.model-exclusions.v1`), so new catalog entries are selected by default. Sidebar size, visibility and scroll position are separately persisted in `coding-agent-pareto.sidebar.v1`.
- Labels have only **On** (collision-aware labeling) and **Off**. The previous Smart/All options were visually redundant. Static original Python charts are not affected.

## Update responsibility

The ChatGPT automation `Coding Agent 模型／價格變更監測及 GHA 發布` (Tue–Sat 07:30 Asia/Taipei) compares official models, effort levels, rates, promotions, historical benchmarks and source links before touching the repository. If actual material differences are verified, it commits new versioned CSV/JSON snapshots and metadata through the GitHub connector, then verifies that existing GHA has rebuilt website JSON/PNG/SVG artifacts. No changes means no commit/no Actions build/no alert. The existing GHA workflow remains a **reproducible build/publish** job, not a claim of automatic live pricing extraction.
