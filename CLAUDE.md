# CLAUDE.md — Bitcoin FIRE Calculator (bitcoincompounding.com)

Guidance for working in this repository. Read this first; it captures what the
app does, how it is wired together, and the non-obvious decisions behind it.

## What this app is

A single-page Flask web app that models **Bitcoin-funded retirement
withdrawals** (FIRE = *Financial Independence, Retire Early*). The user enters a
starting BTC stack and assumptions, and the app projects 30 years of:

- modeled BTC price (compounded by a chosen CAGR curve),
- yearly withdrawal % and USD amount (after optional taxes),
- remaining USD principal and remaining BTC,
- "total value" had no withdrawals been taken.

Results render as a table, three Plotly charts, and a CSV export. Live at
**https://bitcoincompounding.com**. Authored by @bitcoinhornet.

## Tech stack

- **Backend:** Flask 2.2.5, Python. Single module `app.py`. No database.
- **Data/compute:** plain `csv` + arithmetic. `pandas` and `plotly` are in
  `requirements.txt`; only `plotly` is actually used server-side (to emit chart
  JSON). `pandas` is currently unused.
- **Frontend:** server-rendered Jinja2 (`templates/index.html`), Bootstrap 4,
  jQuery, Font Awesome, and Plotly.js (all via CDN). Custom CSS in
  `static/css/styles.css`, custom JS in `static/js/scripts.js`.
- **State:** a flat `visit_count.txt` counter. No sessions, no auth, no DB.

## Repository layout

```
app.py                          # entire backend: routes + financial model
templates/index.html            # the only page (form + results + charts + modal)
static/css/styles.css           # dark theme (#020817 bg, #ff8000 bitcoin orange)
static/js/scripts.js            # form toggling, input formatting, CSV export, visit ping
static/favicon.png              # 325 KB — doubles as the logo image
static/HistoricCAGR.png         # reference chart shown on hover
true_market_mean.csv            # daily "True Market Mean" series; LAST row is the live input
visit_count.txt                 # integer visit counter
requirements.txt                # flask, plotly, pandas
```

## How the model works (the important part)

### Starting price (per selected model)
- **Models 1–4** (CAGR models): start from **Bitcoin True Market Mean** — the
  *last row* of `true_market_mean.csv` (`get_latest_true_market_mean()`). TMM is
  treated as fair value (price spends ~half its time above/below), smoothing the
  4-year cycle.
- **Models 5–7** (Power Law models): start from a hardcoded end-of-*last-year*
  price in `power_law_yearly_prices` — Model 5 = `Middle`, 6 = `Median`,
  7 = `Bottom`.
- **`model_fixed` / `model_range`** (user custom CAGR): fall back to TMM.

`starting_principal_amount = starting_bitcoin_stack * starting_price`.

### CAGR curves (`models` dict, 30 values each)
- Models 1–4: smoothly decreasing CAGR, aggressive→conservative.
- Models 5–7: Power-Law-shaped decay, higher starting CAGR but higher start price.
- `model_fixed`: one user CAGR repeated 30×.
- `model_range`: `calculate_cagr_range(max, min, 30)` — exponential decay max→min.

### Optional inflation adjustment
If the **Inflation %** field is set, each row also gets a `withdrawal_real` value
(`withdrawal / (1 + inflation) ** years_from_now`) shown in a "Withdrawal
(Today's $)" column, and the summary reports totals in today's dollars. Leave it
blank and the table/output is byte-for-byte identical to before the feature.

### Withdrawal logic (per year `i`, `year_offset = withdrawal_starting_year - current_year`)
For each of 30 years:
1. `modeled_price *= (1 + cagr[i])`; `portfolio_return = remaining_principal * cagr[i]`.
2. Before `year_offset`: no withdrawal.
3. From `year_offset` on, one of three modes:
   - **Fixed USD** (`yes ($)`): withdraw a constant dollar amount; if taxes set,
     the *gross* needed is `amount / (1 - taxes)` and that drives the implied %.
   - **Fixed %** (`yes (%)`): withdraw a constant % of `(principal + return)`;
     taxes reduce the net received.
   - **Model-driven** (`No`): use `selected_withdrawal_model` — either the
     **Default** curve (`withdrawal_percentage_models[1]`, a 10%→3% decay over
     ~20 years) or a **Custom** max/min curve from `calculate_withdrawal_model()`.
4. `remaining_principal += portfolio_return - pre_tax_withdrawal`.
5. `remaining_btc_stack = remaining_principal / modeled_price`.

`calculate_withdrawal_model(max, min)` builds a 20-year exponential decay from
max→min (softened 5% via `adjustment_factor = 0.95`, floored at `min`) then
appends 10 more years pinned at `min` → 30 values total.

### Routes
- `GET/POST /` — render form; on POST it first runs `validate_inputs()` and, if
  anything is missing/non-numeric, re-renders the form with an `errors` alert
  (no 500). Otherwise it computes the table + summary card + 3 charts and
  re-renders.
- `GET/POST /increment-visit-count` — increment `visit_count.txt`. Called by JS
  once per browser session (guarded by `sessionStorage`).

### Results UI extras
- **Summary card** (`summary` dict) — plain-language recap above the table:
  starting BTC, first-year withdrawal, lifetime total withdrawn, and either a
  green "lasts through <year>" line or an orange ⚠️ depletion warning.
- **Depletion highlighting** — any year where `remaining_principal <= 0` gets a
  `depleted` flag → rendered with the `.row-depleted` red style; `depletion_year`
  is the first such year.

## Updating the data (operational)

The projections depend on data that **does not auto-update**:
- `true_market_mean.csv` — the **last row's value** is the live starting price
  for Models 1–4. Append new daily rows to keep it current.
- `power_law_yearly_prices` (hardcoded in `app.py`) — per-year Middle/Median/
  Bottom Power Law prices for Models 5–7. Update yearly.
- `bitcoin_historical_prices.csv` — only consumed by the **unused**
  `get_bitcoin_ema()`; not needed for current output.

If projections look stale, check those three first.

## Running locally

```powershell
# from repo root, with venv\ already present
venv\Scripts\python.exe app.py        # serves http://127.0.0.1:5000 (debug=True)
```

`app.run(debug=True)` is for local dev only — never expose the Werkzeug debugger
publicly. Production should run behind gunicorn/uWSGI with debug off.

## Conventions & gotchas

- **Dark theme palette:** background `#020817`, text `#f8fafc`, accent/bitcoin
  orange `#ff8000` (hover `#b35900`). Charts hardcode these same colors in
  `app.py`'s `update_layout` calls — keep them in sync with the CSS.
- **Money/percent parsing:** `clean_numeric_input()` strips `% $ ,` and divides
  by 100 when `is_percentage=True`. Client-side JS in `scripts.js` adds/removes
  `%`/`$` formatting on focus/blur and strips it again on submit.
- **Custom CAGR/withdrawal inputs are `type="text"`**, so their `step`/`min`/`max`
  attributes are inert. Client validation is cosmetic; the real guard is
  `validate_inputs()` on the server.
- **Form is POST-only** — results can't be bookmarked or shared via URL.
- `years` is defined twice (global `range(0,30)` and a local `range(1,21)` inside
  `calculate_withdrawal_model`); they are independent.

## Recently addressed (June 2026 review)

- Deduplicated `scripts.js` (was ~50% copy-pasted; visit ping/export listeners
  were double-registered).
- Removed dead `get_bitcoin_ema()` + `bitcoin_historical_prices.csv`, dropped
  unused `pandas` from requirements.
- Pinned Plotly to `2.35.2` (was `plotly-latest` → frozen deprecated v1.58.5),
  removed the duplicate slim jQuery, matched Bootstrap CSS/JS at 4.5.2.
- Wrapped the top models table in `table-responsive` for mobile.
- Added server-side `validate_inputs()` so empty/bad custom fields show a
  friendly alert instead of a 500; made `debug` opt-in via `FLASK_DEBUG`.
- Added the optional inflation adjustment, the plain-language summary card, and
  depletion-year highlighting.

## Still open / ideas

- No currency choice (USD only), no shareable result URLs.
- `power_law_yearly_prices` + `true_market_mean.csv` are still manually
  maintained — consider fetching live data.
- No automated tests committed (the review used an ad-hoc Flask test-client
  harness; consider adding `pytest` cases that lock the model output hashes).

## Working agreements for this repo

- Keep changes **surgical** and match the existing style; this is a small,
  single-author project, not an enterprise codebase.
- Preserve the financial-model math unless a change is explicitly requested and
  verified — these numbers are the product. Diff before/after outputs when you
  touch `calculate_*`, the withdrawal loop, or the `models`/price dicts.
- When editing `app.py` chart code, keep colors consistent with `styles.css`.
- There is **no test suite and no git history** here. Verify changes by running
  the app and checking a known scenario end-to-end.
