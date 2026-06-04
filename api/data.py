"""
Vercel serverless function: GET /api/data

Returns the small VOLATILE values the FIRE calculator needs: the current year
(server clock) and Bitcoin's True Market Mean (from researchbitcoin.net, which
requires a secret API token). The FIRE calculator does NOT use a live spot price
(it starts from the True Market Mean / Power-Law), so no spot fetch is needed.

This is the only server-side code — purely to keep the TMM token secret (everything
else, all the math and model data, is static/client-side). The response is edge-cached
(stale-while-revalidate), so the upstream API is hit at most a few times a day and a
brief outage is invisible (the edge keeps serving the last good value).

Env var required: RESEARCHBITCOIN_TOKEN  (set in the Vercel project settings)
"""
from http.server import BaseHTTPRequestHandler
import json
import os
import urllib.request
import urllib.parse
from datetime import datetime, timezone, timedelta

FALLBACK_TMM = 78024.0
TMM_ENDPOINT = "https://api.researchbitcoin.net/v2/cointime_statistics/true_market_meanprice"


def fetch_true_market_mean():
    """Latest True Market Mean from researchbitcoin (requires X-API-Token)."""
    token = os.environ.get("RESEARCHBITCOIN_TOKEN")
    if not token:
        return None
    now = datetime.now(timezone.utc)
    # to_time must be <= now (the API rejects future dates). Use the current instant; pull a few
    # days back to stay robust to publication lag, then take the most recent value.
    params = urllib.parse.urlencode({
        "from_time": (now.date() - timedelta(days=6)).isoformat(),
        "to_time": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "resolution": "d1",
        "output_format": "json",
    })
    req = urllib.request.Request(
        TMM_ENDPOINT + "?" + params,
        headers={"Accept": "application/json", "X-API-Token": token, "User-Agent": "bfc/1.0"},
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    rows = (data or {}).get("data") or []
    vals = [r.get("true_market_meanprice") for r in rows if r.get("true_market_meanprice") is not None]
    return float(vals[-1]) if vals else None


def build_app_data():
    now = datetime.now(timezone.utc)
    try:
        tmm = fetch_true_market_mean()
    except Exception:
        tmm = None
    return {
        "currentYear": now.year,
        "lastYear": now.year - 1,
        "trueMarketMean": tmm if tmm else FALLBACK_TMM,
        # Tiny monitoring flag (no secrets): true = live value, false = served the fallback.
        "_fresh": {"tmm": tmm is not None},
    }


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            payload = build_app_data()
        except Exception as e:
            now = datetime.now(timezone.utc)
            payload = {"currentYear": now.year, "lastYear": now.year - 1,
                       "trueMarketMean": FALLBACK_TMM, "_error": str(e)}
        body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)
