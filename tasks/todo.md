# Bitcoin FIRE Calculator — Review & Enhancement (2026-06-01)

Full review of the live app (bitcoincompounding.com) + verified improvements.

## Batch 1 — Safe cleanup (no math change) ✅
- [x] Deduplicate `scripts.js` (was ~50% copy-pasted; double-registered handlers)
- [x] Remove dead `get_bitcoin_ema()` + delete `bitcoin_historical_prices.csv`
- [x] Drop unused `pandas` from `requirements.txt`
- [x] Pin Plotly `2.35.2` (was deprecated `plotly-latest` v1.58.5)
- [x] Remove duplicate slim jQuery; match Bootstrap CSS/JS at 4.5.2
- [x] Wrap top models table in `table-responsive` (mobile overflow)

## Batch 2 — Backend hardening ✅
- [x] `validate_inputs()` — empty/bad custom fields show an alert, not a 500
- [x] Guard `get_latest_true_market_mean()` returning None
- [x] `debug` is opt-in via `FLASK_DEBUG=1`

## Batch 3 — UX features ✅
- [x] Plain-language summary card above results
- [x] Depletion-year detection + red row highlighting + warning
- [x] Optional inflation adjustment (Today's $ column + real-dollar summary)

## Verification
- Locked a 4-scenario output hash via Flask test client BEFORE changes; all four
  hashes IDENTICAL after every batch (math provably unchanged).
- 7 formerly-crashing inputs now return 200 + friendly errors.
- Visual confirmation via playwright on a local server: summary card, inflation
  column, and depletion highlighting all render; browser console now 0 errors
  (was: deprecated-Plotly warning).
- `python -m py_compile app.py` clean.

## Deliverables
- New `CLAUDE.md` documenting the app, model math, data-update procedure, and
  conventions.
- Screenshots in `.playwright-cli/screenshots/`.

## Still open (not done)
- Currency selection (USD only), shareable result URLs.
- Live data fetch for Power Law prices / True Market Mean (currently manual CSV).
- Committed automated tests (pytest locking model-output hashes).
