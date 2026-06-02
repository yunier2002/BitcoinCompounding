# CLAUDE.md — Bitcoin FIRE Calculator (bitcoincompounding.com)

Guidance for working in this repository. Read this first; it captures what the
app does, how it is wired together, and the non-obvious decisions behind it.

## What this app is

A single-page web app that models **Bitcoin-funded retirement withdrawals**
(FIRE = *Financial Independence, Retire Early*). The user enters a starting BTC
stack and assumptions, and the app projects 30 years of:

- modeled BTC price (compounded by a chosen CAGR curve),
- yearly withdrawal % and USD amount (after optional taxes),
- remaining USD principal and remaining BTC,
- "total value" had no withdrawals been taken.

Results render as KPI cards, a year-by-year table (stacked cards on mobile),
three Plotly charts, and a CSV export. Live at **https://bitcoincompounding.com**.
Authored by @bitcoinhornet.

## Architecture (important — changed June 2026)

**The calculation runs entirely in the browser.** Flask is now just a page
renderer + data provider; there is no server-side math and no form POST.

- `GET /` reads the latest data and embeds it into the page as
  `window.APP_DATA`, then renders `index.html`. The browser does everything else.
- This makes the privacy/offline goals real: the user's BTC amount **never leaves
  the device**, results are instant, the tool works offline, and scenarios are
  shareable via URL with no server state.

```js
window.APP_DATA = {
  currentYear, lastYear,
  trueMarketMean,           // latest row of true_market_mean.csv
  powerLawYearlyPrices,     // hardcoded dict in app.py
  models,                   // 7 × 30 CAGR arrays
  defaultWithdrawalModel,   // withdrawal_percentage_models[1]
}
```

## Tech stack

- **Backend:** Flask, single module `app.py`. No database. Only stdlib + Flask.
  (Plotly/pandas are no longer server dependencies — `requirements.txt` is just Flask.)
- **Frontend:** server-rendered Jinja2 shell (`templates/index.html`) + vanilla JS.
  - `static/js/calculator.js` — the model math (pure functions; `window.BFC`).
  - `static/js/app.js` — UI: read inputs, validate, render KPIs/table/cards/charts,
    conditional fields, model cards, theme toggle, shareable URL, CSV export, offline download.
  - `static/js/plotly-2.35.2.min.js` — **vendored** Plotly (no CDN → true offline).
  - `static/css/styles.css` — dark theme (default) + light theme via `body.light`.
- **State:** a flat `visit_count.txt` counter (anonymous ping from JS, once per session).

## Repository layout

```
app.py                          # Flask: serves the page + embeds APP_DATA; /increment-visit-count
templates/index.html            # page shell: topbar, input panel, results scaffold, compare + education accordions
static/js/calculator.js         # MODEL MATH (ported from the old server-side app.py)
static/js/app.js                # all UI wiring & rendering
static/js/plotly-2.35.2.min.js  # vendored Plotly (~4.5 MB)
static/css/styles.css           # dark + light themes (CSS variables)
static/favicon.png              # 325 KB flame icon (also the header logo)
static/HistoricCAGR.png         # legacy reference image (not currently shown)
true_market_mean.csv            # daily "True Market Mean"; LAST row is the live starting price for Models 1-4
visit_count.txt                 # integer visit counter
mockups/                        # the 3 redesign mockups (A chosen); kept for reference
requirements.txt                # flask
```

## How the model works (now in `calculator.js`, ported verbatim from old `app.py`)

### Starting price (per selected model)
- **Models 1–4** (CAGR): start from **True Market Mean** (`APP_DATA.trueMarketMean`).
- **Models 5–7** (Power Law): start from the hardcoded end-of-*last-year* price —
  5 = `Middle`, 6 = `Median`, 7 = `Bottom`.
- **Advanced custom** (`model_fixed` / `model_range`): fall back to True Market Mean.

`startingPrincipal = startingStack * startingPrice`.

### CAGR curves
- Models 1–7: the 30-value arrays in `APP_DATA.models`.
- `model_fixed`: one user CAGR × 30. `model_range`: `calculateCagrRange(max,min,30)` (exp decay).

### Horizon
The projection covers **`current_year` through `current_year + 30` inclusive = 31 rows**
(constant `HORIZON` in calculator.js), so it always spans a full 30 years forward and
the runway reads 30. The 30-value model arrays hold their last value for the final year;
`calculateCagrRange`/`calculateWithdrawalModel` produce `HORIZON` values.

### Withdrawal modes (from `yearOffset = startYear - currentYear`)
- **Fixed USD** (`yes ($)`): constant dollars; taxes gross-up the implied % via `usd/(1-taxes)`.
  Optional `usdReal` checkbox grows the amount with inflation so the **real** value stays constant.
- **Fixed %** (`yes (%)`): constant % of `(principal + return)`; taxes reduce the net.
- **Model-driven** (`No`): `Default` curve (`defaultWithdrawalModel`) or a `Custom`
  max/min curve from `calculateWithdrawalModel()`.
- **Cap / floor** (`withdrawalCap` / `withdrawalFloor`, in today's $, grows with inflation):
  optional limits applied to ANY mode after the per-year amount is computed; the gross
  (principal) draw is scaled proportionally. Great for "only spend up to $X, invest the rest".
- Optional **inflation** adds a real-dollar ("Today's $") column and real-dollar summary.
- Every row carries a **cumulative** total; a year where `remaining_principal <= 0` is
  flagged `depleted` (red row + warning).

`compute(inputs, data)` returns `{ rows, summary }`. The summary's `avgWithdrawal` averages
only the **first 10 drawdown years** (near-term realism), not the full span.

### ⚠️ Parity is the contract
`calculator.js`'s first 30 rows must stay **byte-identical** to the original Python baseline
(the `_parity_*` harness). 9/10 scenarios match exactly; `model_range` intentionally differs
because its CAGR range now re-spreads across the 31-year horizon. Re-run the parity check after
any math change, and don't "improve" the formulas without the user asking — these numbers are
the product. New optional inputs (cap/floor/usdReal) default off, preserving parity.

## UI notes

- **Topbar:** logo + title aligned on one line; right side = Private badge (privacy/
  offline explainer + the "enter 1 BTC, multiply later" tip), Share, Offline, theme toggle.
- **Input panel** (sticky on desktop, stacks on mobile), grouped: *Your stack · Growth
  model · Withdrawals · Adjustments*. Model selection is **Conservative/Balanced/
  Aggressive cards** in two groups — CAGR-based (Aggressive=1, Balanced=2, Conservative=4)
  and Power-Law-based (Aggressive=5, **Balanced=6 = default**, Conservative=7) — plus an
  Advanced section for `model_fixed` / `model_range`. Conditional fields show/hide via
  `syncConditional()` in app.js. Tooltips (`.tip`) on every field.
- **Results:** plain-language summary line → 4 KPI cards → starting-principal note →
  results table (wrapped headers, **no horizontal scroll** desktop; `.year-cards` stacked
  on ≤768px) → Plotly charts (secondary) → Compare-all-models `<details>` (server-rendered
  7×30 table) → "How it works & why" education `<details>`. Tooltips on every column.
- **Theme:** `body.light` toggled, persisted in `localStorage('bfc-theme')`; charts re-render.
- **Shareable URL:** inputs serialize to query params (short keys in `PARAM_MAP`) via
  `history.replaceState`; on load they prefill + auto-calculate. Share button copies the URL
  (note: the URL contains the typed inputs).
- **Offline download:** fetches own assets and inlines CSS/Plotly/calculator/app + the
  embedded `APP_DATA` into one self-contained `.html` (favicon/fonts degrade gracefully).

## Updating the data (operational)

Projections depend on **manually maintained** data — they do not auto-update:
- `true_market_mean.csv` — the **last row's value** is the live starting price for Models 1–4.
- `power_law_yearly_prices` (in `app.py`) — per-year Middle/Median/Bottom for Models 5–7.
These are embedded fresh on each page load. A *downloaded* offline copy freezes them at
download time. If projections look stale, check these two first.

## Running locally

```powershell
# the original venv\ is broken (points to a removed Python 3.7); use any Python 3.10+
python -m venv venv314
venv314\Scripts\python.exe -m pip install flask
venv314\Scripts\python.exe -c "from app import app; app.run(host='127.0.0.1', port=9900)"
# then open http://127.0.0.1:9900
```
`FLASK_DEBUG=1` enables the Werkzeug debugger (local only — it allows RCE; never in prod).

## Git

- `master` = pre-redesign working baseline (commit "Baseline: working app after review fixes…").
  Roll back with `git reset --hard <that-commit>`.
- `redesign-option-a` = the client-side redesign described here.

## Verification (do this after touching the math or render path)

1. **Math parity (critical):** regenerate the Python ground truth with `_parity_gen.py`
   against the *old* server code, then `node _parity_check.js` compares `calculator.js`
   output cell-for-cell. Must print `ALL SCENARIOS MATCH` (10 scenarios, ~2,760 cells).
   In-browser, load a scenario via URL (e.g. `/?btc=5&model=6&year=2026&fixed=no&wm=default`)
   and confirm row 1 = `2026 · 48.8% · $144,336 · 10.0% · $236,680 · $72,168 · $649,512 · 4.50000000 · $721,680`.
2. **Functional:** URL prefill + auto-calc; conditional fields; model cards; CSV export;
   theme persists; offline download builds a file that calculates with no network.
3. **Visual:** playwright at 1440px and 390px — header/logo alignment, KPIs, table (desktop)
   vs stacked cards (mobile, no horizontal scroll), light + dark.
4. Browser console must be clean (0 errors/warnings).

## Working agreements

- Keep changes **surgical** and match existing style; this is a small, single-author project.
- **Never change the model math** unless explicitly asked — and if you do, re-run the parity
  check before sign-off.
- There is no automated test suite committed; the parity harness (`_parity_*`, gitignored) is
  the safety net. Verify by running the app, not by assertion.
