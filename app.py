import os
import json
import csv
import base64
from datetime import datetime
from flask import Flask, render_template

app = Flask(__name__)


def _load_logo_uri():
    """Base64 data URI for the logo, baked into the page so it always renders —
    online AND in the self-contained offline download — with no runtime fetch."""
    for path in ('static/logo.png', 'static/favicon.png'):
        try:
            with open(path, 'rb') as f:
                return 'data:image/png;base64,' + base64.b64encode(f.read()).decode('ascii')
        except OSError:
            continue
    return ''


LOGO_URI = _load_logo_uri()


def get_latest_true_market_mean():
    """Return the most recent True Market Mean value from the CSV, or None."""
    with open('true_market_mean.csv', mode="r", newline="") as file:
        reader = list(csv.reader(file))
        if len(reader) > 1:
            latest_entry = reader[-1]
            if latest_entry:
                return float(latest_entry[1])
    return None


current_year = datetime.now().year
last_year = current_year - 1

# Power Law model price predictions (end-of-year). Drives Models 5-7 starting price.
power_law_yearly_prices = {
    "2023": {"Middle": 69000, "Bottom": 24000, "Median": 46500},
    "2024": {"Middle": 100000, "Bottom": 36000, "Median": 68000},
    "2025": {"Middle": 143000, "Bottom": 51000, "Median": 97000},
    "2026": {"Middle": 199000, "Bottom": 71000, "Median": 135000},
    "2027": {"Middle": 273000, "Bottom": 97000, "Median": 185000},
    "2028": {"Middle": 368000, "Bottom": 131000, "Median": 249500},
    "2029": {"Middle": 491000, "Bottom": 174000, "Median": 332500},
    "2030": {"Middle": 644000, "Bottom": 229000, "Median": 436500},
    "2031": {"Middle": 834000, "Bottom": 296000, "Median": 565000},
    "2032": {"Middle": 1071000, "Bottom": 380000, "Median": 725500},
}

# Decreasing CAGR curves (30 years each). Models 1-4 = CAGR-based, 5-7 = Power-Law-based.
models = {
    1: [0.4500, 0.4375, 0.4253, 0.4135, 0.4020, 0.3908, 0.3800, 0.3694, 0.3591, 0.3492, 0.3394, 0.3300, 0.3208, 0.3119, 0.3032,
        0.2948, 0.2866, 0.2787, 0.2709, 0.2634, 0.2561, 0.2489, 0.2420, 0.2353, 0.2288, 0.2224, 0.2162, 0.2102, 0.2044, 0.1987],
    2: [0.4000, 0.3897, 0.3797, 0.3700, 0.3605, 0.3512, 0.3422, 0.3334, 0.3249, 0.3165, 0.3084, 0.3005, 0.2928, 0.2852, 0.2779,
        0.2708, 0.2638, 0.2571, 0.2505, 0.2440, 0.2378, 0.2317, 0.2257, 0.2199, 0.2143, 0.2088, 0.2034, 0.1982, 0.1931, 0.1881],
    3: [0.3500, 0.3419, 0.3339, 0.3261, 0.3186, 0.3112, 0.3039, 0.2969, 0.2900, 0.2832, 0.2766, 0.2702, 0.2639, 0.2578, 0.2518,
        0.2459, 0.2402, 0.2346, 0.2292, 0.2238, 0.2186, 0.2135, 0.2086, 0.2037, 0.1990, 0.1944, 0.1898, 0.1854, 0.1811, 0.1769],
    4: [0.3000, 0.2939, 0.2879, 0.2820, 0.2762, 0.2706, 0.2650, 0.2596, 0.2543, 0.2491, 0.2440, 0.2390, 0.2341, 0.2293, 0.2247,
        0.2201, 0.2156, 0.2112, 0.2068, 0.2026, 0.1985, 0.1944, 0.1904, 0.1865, 0.1827, 0.1790, 0.1753, 0.1717, 0.1682, 0.1648],
    5: [0.4839, 0.4493, 0.4210, 0.3920, 0.3709, 0.3480, 0.3312, 0.3116, 0.2950, 0.2832, 0.2698, 0.2564, 0.2446, 0.2340, 0.2220,
        0.2100, 0.1980, 0.1861, 0.1767, 0.1678, 0.1593, 0.1512, 0.1436, 0.1363, 0.1294, 0.1228, 0.1166, 0.1107, 0.1051, 0.0998],
    6: [0.4880, 0.4624, 0.4265, 0.3920, 0.3698, 0.3486, 0.3307, 0.3128, 0.2954, 0.2807, 0.2702, 0.2572, 0.2456, 0.2367, 0.2273,
        0.2164, 0.2062, 0.1960, 0.1861, 0.1767, 0.1678, 0.1593, 0.1512, 0.1436, 0.1363, 0.1294, 0.1228, 0.1166, 0.1107, 0.1051],
    7: [0.5000, 0.5000, 0.4167, 0.3912, 0.3662, 0.3495, 0.3282, 0.3141, 0.2946, 0.2838, 0.2711, 0.2567, 0.2455, 0.2371, 0.2276,
        0.2173, 0.2038, 0.1960, 0.1861, 0.1767, 0.1678, 0.1593, 0.1512, 0.1436, 0.1363, 0.1294, 0.1228, 0.1166, 0.1107, 0.1051]
}

# Default withdrawal-percentage curve (10% -> 3% over ~20 years, then flat).
withdrawal_percentage_models = {
    1: [0.1000, 0.0942, 0.0887, 0.0835, 0.0786, 0.0740, 0.0697, 0.0657, 0.0618, 0.0582, 0.0548, 0.0516, 0.0486, 0.0458, 0.0431,
        0.0406, 0.0382, 0.0360, 0.0339, 0.0319, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300]
}


def static_version():
    """A cache-busting token that changes whenever the JS/CSS changes, so browsers
    never serve a stale app.js/styles.css after a deploy."""
    paths = ['static/js/app.js', 'static/js/calculator.js', 'static/css/styles.css']
    try:
        return str(int(max(os.path.getmtime(p) for p in paths)))
    except OSError:
        return '1'


def build_app_data():
    """Constants the browser needs to run the calculation entirely client-side.
    Embedded fresh on every page load (so True Market Mean / Power Law stay current)."""
    return {
        'currentYear': current_year,
        'lastYear': last_year,
        'trueMarketMean': get_latest_true_market_mean(),
        'powerLawYearlyPrices': power_law_yearly_prices,
        'models': models,
        'defaultWithdrawalModel': withdrawal_percentage_models[1],
    }


@app.route('/', methods=['GET', 'POST'])
def index():
    tmm = get_latest_true_market_mean()
    true_market_mean_starting_price = f"${tmm:,.0f}" if tmm is not None else "N/A"
    return render_template(
        'index.html',
        app_data_json=json.dumps(build_app_data()),
        models=models,
        power_law_yearly_prices=power_law_yearly_prices,
        current_year=current_year,
        last_year=last_year,
        true_market_mean_starting_price=true_market_mean_starting_price,
        asset_version=static_version(),
        logo_uri=LOGO_URI,
    )


@app.route('/increment-visit-count', methods=['POST', 'GET'])
def increment_visit_count():
    try:
        with open('visit_count.txt', 'r') as file:
            current_count = int(file.read())
    except (FileNotFoundError, ValueError):
        current_count = 0

    current_count += 1

    try:
        with open('visit_count.txt', 'w') as file:
            file.write(str(current_count))
    except Exception as e:
        app.logger.error(f"Error writing visit count: {e}")

    return 'Visit counted', 200


if __name__ == '__main__':
    # Debug must be opt-in: the Werkzeug debugger allows remote code execution.
    # Enable locally with FLASK_DEBUG=1; production should run via gunicorn/uWSGI.
    app.run(debug=os.environ.get('FLASK_DEBUG') == '1')
