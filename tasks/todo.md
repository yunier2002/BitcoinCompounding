# Bitcoin FIRE Calculator — Redesign (Option A, client-side) — 2026-06-01

Branch `redesign-option-a` (baseline preserved on `master`).

## Done & verified ✅
- [x] **Git restore point**: `master` = working baseline; redesign on its own branch.
- [x] **Client-side calculation** — ported app.py math to `static/js/calculator.js`.
      Parity verified: 10 scenarios / ~2,760 cells **byte-identical** to Python (Node
      `_parity_check.js`) + in-browser spot-check.
- [x] **app.py** slimmed to a data provider (embeds `APP_DATA`); no server math/POST.
      Plotly/pandas dropped from `requirements.txt`.
- [x] **Option A layout**: header bar with aligned logo+title; sticky grouped input panel;
      KPI cards; results table; secondary charts.
- [x] **Model cards** Conservative/Balanced/Aggressive in 2 groups (CAGR 1/2/4, Power Law
      5/6/7, default 6) + Advanced custom (fixed / range).
- [x] **No horizontal scroll**: desktop wrapped-header table; **mobile stacked per-year cards**.
- [x] **Tooltips** on every input and every results column.
- [x] **Inflation column** + **depletion warning** (red rows + summary callout).
- [x] **Compare all models** `<details>` (full 7×30) + **education accordion** ("why not
      today's price", CAGR vs yearly returns, the two families).
- [x] **Light/dark theme** toggle (persisted; charts re-theme).
- [x] **Shareable URL** (prefill + auto-calc) + **Privacy badge** + **Offline download**
      (self-contained HTML, all assets inlined, verified).
- [x] Conditional fields (fixed %/$, custom withdrawal, advanced CAGR) verified.
- [x] Console clean (0 errors/warnings) on desktop + mobile, light + dark.

## Verification harness (gitignored)
- `_parity_gen.py` (run vs OLD server code) -> `_parity_expected.json` + `_parity_appdata.json`
- `_parity_check.js` (Node) -> `ALL SCENARIOS MATCH`

## Still open / ideas (not done)
- Inline favicon as base64 so the offline copy shows the logo (cosmetic).
- Optional: localize currency; pre-pick model tier descriptions in cards.
