"""
LOCAL development server only — mirrors the Vercel static + serverless-function setup.
Vercel does NOT use this file (it serves index.html + static/ statically and runs
api/data.py as a function). Run locally:

    python devserver.py            # http://127.0.0.1:9900
    RESEARCHBITCOIN_TOKEN=xxx python devserver.py   # to exercise the live TMM fetch

Without the token set, /api/data returns the fallback value (exactly how the deployed
function degrades if the token/API is unavailable).
"""
import importlib.util
import os
from flask import Flask, send_from_directory, jsonify

ROOT = os.path.dirname(os.path.abspath(__file__))

_spec = importlib.util.spec_from_file_location("apidata", os.path.join(ROOT, "api", "data.py"))
_apidata = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_apidata)

app = Flask(__name__, static_folder=None)


@app.route("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.route("/static/<path:p>")
def static_files(p):
    return send_from_directory(os.path.join(ROOT, "static"), p)


@app.route("/api/data")
def api_data():
    resp = jsonify(_apidata.build_app_data())
    resp.headers["Cache-Control"] = "public, s-maxage=21600, stale-while-revalidate=86400"
    return resp


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=9900, debug=False)
