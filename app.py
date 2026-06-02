import os
from flask import Flask, render_template, request
import plotly.graph_objs as go
import plotly
import json
from datetime import datetime
import csv

app = Flask(__name__)

def calculate_withdrawal_model(initial_rate, final_rate):
    years = list(range(1, 21))

    # Establish base rates using the first and last values as anchors for an exponential decay
    rate_decay = (final_rate / initial_rate) ** (1 / (len(years) - 1))  # Calculate the decay factor

    # Create a base slope of withdrawal percentages using exponential decay
    base_withdrawal_percents = [initial_rate * (rate_decay ** i) for i in range(len(years))]  # Divide by 100 for percentage

    # Slope adjustment factor: 0.80 means the slope will decrease 20% slower
    adjustment_factor = 0.95

    # Adjust the base slope by the specified factor
    # To decrease the slope 20% slower, we adjust the decay factor to be 20% closer to 1 (no decay)
    adjusted_decay = 1 - (1 - rate_decay) * adjustment_factor
    adjusted_withdrawal_percents = [initial_rate * (adjusted_decay ** i) for i in range(len(years))]  # Divide by 100 for percentage

    # Ensure that the adjusted percentages do not fall below a minimum percentage
    adjusted_withdrawal_percents = [max(round(percent, 4), final_rate) for percent in adjusted_withdrawal_percents]  # Divide final_rate by 100

    # Add 10 more values to the adjusted_withdrawal_percents with the value of final_rate
    final_rate_decimal = round(final_rate, 4)  # Convert to decimal for percentage
    adjusted_withdrawal_percents.extend([final_rate_decimal] * 10)  # Add 10 more values

    return adjusted_withdrawal_percents

def calculate_cagr_range(max_cagr, min_cagr, years):
    """Calculate a decreasing range of CAGR values from max to min over the specified number of years."""
    rate_decay = (min_cagr / max_cagr) ** (1 / (years - 1))
    return [max_cagr * (rate_decay ** i) for i in range(years)]

def get_latest_true_market_mean():
    with open('true_market_mean.csv', mode="r", newline="") as file:
        reader = list(csv.reader(file))  # Convert to list to access last row easily
        if len(reader) > 1:  # Ensure there is data besides the header
            latest_entry = reader[-1]  # Get the last row

            if latest_entry:
                print(f"Latest True Market Mean: {latest_entry[1]} on {latest_entry[0]}")

            return float(latest_entry[1])  # Return (date, value)

    print("No data found in CSV.")
    return None

def clean_numeric_input(value, is_percentage=False):
    """Removes non-numeric characters and converts to float. Optionally divides percentage by 100."""
    if value:
        value = value.replace('%', '').replace('$', '').replace(',', '').strip()
        try:
            value = float(value)
            return value / 100 if is_percentage else value
        except ValueError:
            return None  # Return None if conversion fails
    return None

def validate_inputs(form_data):
    """Return a list of human-readable error messages for an invalid submission.

    Guards every code path in index() that would otherwise raise on empty or
    non-numeric input (the HTML 'required' attributes are client-side only).
    """
    errors = []

    if clean_numeric_input(form_data.get('bitcoin_stack')) is None:
        errors.append("Enter a valid Bitcoin stack (a positive number of BTC).")

    try:
        int(form_data.get('withdrawal_starting_year', ''))
    except (TypeError, ValueError):
        errors.append("Select a valid withdrawal starting year.")

    model_number = form_data.get('model_number')
    if model_number == 'model_fixed':
        if clean_numeric_input(form_data.get('custom_model_fixed')) is None:
            errors.append("Enter a Fixed CAGR % for the custom model.")
    elif model_number == 'model_range':
        if clean_numeric_input(form_data.get('max_custom_model_range')) is None \
                or clean_numeric_input(form_data.get('min_custom_model_range')) is None:
            errors.append("Enter both Max % and Min % for the custom CAGR range.")

    fixed_withdrawal = form_data.get('fixed_withdrawal')
    if fixed_withdrawal == 'yes (%)':
        if clean_numeric_input(form_data.get('withdrawal_percentage')) is None:
            errors.append("Enter a withdrawal percentage.")
    elif fixed_withdrawal == 'yes ($)':
        if clean_numeric_input(form_data.get('withdrawal_usd')) is None:
            errors.append("Enter a withdrawal amount in dollars.")
    elif form_data.get('withdrawal_model') == 'custom':
        if clean_numeric_input(form_data.get('max_withdrawal')) is None \
                or clean_numeric_input(form_data.get('min_withdrawal')) is None:
            errors.append("Enter both Max % and Min % for the custom withdrawal model.")

    if form_data.get('taxes'):
        if clean_numeric_input(form_data.get('taxes')) is None:
            errors.append("Taxes must be a valid percentage, or left blank.")

    if form_data.get('inflation'):
        if clean_numeric_input(form_data.get('inflation')) is None:
            errors.append("Inflation must be a valid percentage, or left blank.")

    return errors

current_year = datetime.now().year
last_year = current_year - 1
next_year = current_year + 1
years = list(range(0, 30))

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

withdrawal_percentage_models = {
    1: [0.1000, 0.0942, 0.0887, 0.0835, 0.0786, 0.0740, 0.0697, 0.0657, 0.0618, 0.0582, 0.0548, 0.0516, 0.0486, 0.0458, 0.0431,
        0.0406, 0.0382, 0.0360, 0.0339, 0.0319, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300, 0.0300]
}

@app.route('/', methods=['GET', 'POST'])
def index():
    main_table_data = []
    form_data = {
        'bitcoin_stack': '',
        'model_number': '6',
        'custom_model_fixed': '',
        'max_custom_model_range': '',
        'min_custom_model_range': '',
        'withdrawal_starting_year': '',
        'fixed_withdrawal': 'no',
        'withdrawal_percentage': '',
        'withdrawal_usd': '',
        'max_withdrawal': '',
        'min_withdrawal': '',
        'taxes': '',
        'inflation': ''
    }

    # Create Plotly figure
    fig = go.Figure()

    # Convert the figure to JSON
    graphJSON = json.dumps(fig, cls=plotly.utils.PlotlyJSONEncoder)

    # Bitcoin True Market Mean price for displaying in page
    true_market_mean_value = get_latest_true_market_mean()
    true_market_mean_starting_price = (
        f"${true_market_mean_value:,.0f}" if true_market_mean_value is not None else "N/A"
    )

    if request.method == 'POST':
        # Update form_data with submitted values
        form_data.update(request.form.to_dict())

        # Validate before doing any math so bad/empty input shows a message, not a 500
        errors = validate_inputs(form_data)
        if errors:
            return render_template('index.html', form_data=form_data, models=models, graphJSON=graphJSON,
                                   current_year=current_year, last_year=last_year,
                                   true_market_mean_starting_price=true_market_mean_starting_price,
                                   power_law_yearly_prices=power_law_yearly_prices, errors=errors)

        # Variables that hold values
        starting_bitcoin_stack = float(form_data['bitcoin_stack'])
        model_number = form_data['model_number']
        custom_model_fixed = form_data['model_number'] == 'model_fixed'
        custom_model_range = form_data['model_number'] == 'model_range'
        withdrawal_starting_year = int(form_data['withdrawal_starting_year'])

        fixed_withdrawal_percentage = form_data['fixed_withdrawal'] == 'yes (%)'
        fixed_withdrawal_usd = form_data['fixed_withdrawal'] == 'yes ($)'
        withdrawal_model = form_data['withdrawal_model']
        max_withdrawal = clean_numeric_input(form_data['max_withdrawal'], is_percentage=True)
        min_withdrawal = clean_numeric_input(form_data['min_withdrawal'], is_percentage=True)
        user_withdrawal_percentage = clean_numeric_input(form_data['withdrawal_percentage'], is_percentage=True) if fixed_withdrawal_percentage else None
        user_withdrawal_usd = clean_numeric_input(form_data['withdrawal_usd']) if fixed_withdrawal_usd else None
        taxes = clean_numeric_input(form_data['taxes'], is_percentage=True) if 'taxes' in form_data and form_data['taxes'] else None
        inflation = clean_numeric_input(form_data['inflation'], is_percentage=True) if form_data.get('inflation') else None

        # Accumulators for the plain-language summary card
        total_withdrawn = 0.0
        total_withdrawn_real = 0.0
        depletion_year = None
        first_withdrawal_amount = None
        first_withdrawal_real = None

        # Determine which withdrawal model to use
        selected_withdrawal_model = withdrawal_percentage_models[1]

        if not fixed_withdrawal_percentage:
            if withdrawal_model == 'custom' and max_withdrawal is not None and min_withdrawal is not None:
                if max_withdrawal < min_withdrawal:
                    min_withdrawal = max_withdrawal
                # Call the calculate_model function with max and min withdrawal rates
                selected_withdrawal_model = calculate_withdrawal_model(max_withdrawal, min_withdrawal)

        # Get starting price to use based on power law model predictions from last year close, or just use actual bitcoin close price for CAGR models
        if model_number == '5':
            starting_price = power_law_yearly_prices[str(last_year)]['Middle']
        elif model_number == '6':
            starting_price = power_law_yearly_prices[str(last_year)]['Median']
        elif model_number == '7':
            starting_price = power_law_yearly_prices[str(last_year)]['Bottom']
        else:
            starting_price = get_latest_true_market_mean()

        # Calculate starting principal amount
        starting_principal_amount = starting_bitcoin_stack * starting_price

        # Initialize values for calculations
        remaining_principal = starting_principal_amount
        modeled_price = starting_price

        # Handle custom model calculations
        try:
            # First attempt to treat model_number as an integer key to fetch predefined CAGRs
            cagrs = models[int(model_number)]
        except (ValueError, KeyError):
            # Handle non-integer model numbers or missing keys in the models dictionary
            if custom_model_fixed:
                # If custom fixed CAGR is specified
                custom_model_fixed_percentage = clean_numeric_input(form_data['custom_model_fixed'], is_percentage=True) if custom_model_fixed else None
                cagrs = [custom_model_fixed_percentage] * 30  # Apply fixed CAGR for all years
            elif custom_model_range:
                # If custom CAGR range is specified
                max_custom_model_range = clean_numeric_input(form_data['max_custom_model_range'],
                                                             is_percentage=True)
                min_custom_model_range = clean_numeric_input(form_data['min_custom_model_range'],
                                                             is_percentage=True)

                if max_custom_model_range is not None and min_custom_model_range is not None:
                    if max_custom_model_range < min_custom_model_range:
                        min_custom_model_range = max_custom_model_range

                cagrs = calculate_cagr_range(max_custom_model_range, min_custom_model_range, 30)
            else:
                # Fallback if no valid model number is provided or custom settings are incomplete
                cagrs = [0] * 30

        # Calculate the offset from the base year
        year_offset = withdrawal_starting_year - current_year

        for i, year in enumerate(years):
            # Select CAGR from the models
            #cagr = models[model_number][year]

            cagr = cagrs[i]
            modeled_price += modeled_price * cagr
            portfolio_return = remaining_principal * cagr

            if i < year_offset:
                withdrawal_percentage = 0
                withdrawal_amount = 0
                pre_tax_withdrawal = 0
            else:
                if fixed_withdrawal_usd:
                    # If withdrawal is a fixed USD amount
                    withdrawal_amount = user_withdrawal_usd
                    pre_tax_withdrawal = withdrawal_amount
                    # Recalculate withdrawal_percentage to include taxes
                    effective_portfolio = remaining_principal + portfolio_return
                    if taxes:
                        # Calculate the gross amount needed to achieve the desired net withdrawal after taxes
                        gross_withdrawal_amount = withdrawal_amount / (1 - taxes)
                        # Calculate the withdrawal percentage based on the gross amount
                        withdrawal_percentage = gross_withdrawal_amount / effective_portfolio if effective_portfolio > 0 else 0
                    else:
                        withdrawal_percentage = withdrawal_amount / effective_portfolio if effective_portfolio > 0 else 0
                elif fixed_withdrawal_percentage:
                    # If withdrawal is a fixed percentage
                    withdrawal_percentage = user_withdrawal_percentage
                    pre_tax_withdrawal = (remaining_principal + portfolio_return) * withdrawal_percentage
                    # Reduce withdrawal by taxes
                    withdrawal_amount = pre_tax_withdrawal * (1 - taxes) if taxes else pre_tax_withdrawal
                else:
                    # Use model-driven withdrawal percentage
                    adjusted_index = min(i - year_offset, len(selected_withdrawal_model) - 1)
                    withdrawal_percentage = selected_withdrawal_model[adjusted_index]
                    pre_tax_withdrawal = (remaining_principal + portfolio_return) * withdrawal_percentage
                    # Reduce withdrawal by taxes
                    withdrawal_amount = pre_tax_withdrawal * (1 - taxes) if taxes else pre_tax_withdrawal

            # Calculate remaining principal, adjusted for taxes if withdrawal is fixed USD
            remaining_principal = remaining_principal + portfolio_return - pre_tax_withdrawal
            # if fixed_withdrawal_usd and taxes:
            #     remaining_principal = remaining_principal + portfolio_return - (withdrawal_amount * (1 + taxes))
            # else:
            #     remaining_principal = remaining_principal + portfolio_return - withdrawal_amount
            # Calculate remaining btc amount
            remaining_btc_stack = remaining_principal / modeled_price if modeled_price != 0 else 0
            # Calculate total value
            total_value = pre_tax_withdrawal + remaining_principal

            # Inflation discount: value in today's dollars (year is years from now)
            real_factor = (1 + inflation) ** year if inflation else 1
            withdrawal_real = withdrawal_amount / real_factor

            # Flag the first year the portfolio runs out of money
            depleted = remaining_principal <= 0
            if depleted and depletion_year is None:
                depletion_year = current_year + year

            # Track summary totals (only over years where a withdrawal is taken)
            if withdrawal_amount:
                total_withdrawn += withdrawal_amount
                total_withdrawn_real += withdrawal_real
                if first_withdrawal_amount is None:
                    first_withdrawal_amount = withdrawal_amount
                    first_withdrawal_real = withdrawal_real

            # Append the calculated values to the main table data list
            row = {
                'year': current_year + year,
                'cagr': f"{cagr * 100:.1f}%",
                'modeled_price': f"${modeled_price:,.0f}",
                'withdrawal_percentage': f"{withdrawal_percentage * 100:.1f}%",
                'portfolio_return': f"${portfolio_return:,.0f}",
                'withdrawal_amount': f"${withdrawal_amount:,.0f}",
                'remaining_principal': f"${remaining_principal:,.0f}",
                'remaining_btc_stack': f"{remaining_btc_stack:,.8f}",
                'total_value': f"${total_value:,.0f}",
                'depleted': depleted,
            }
            if inflation:
                row['withdrawal_real'] = f"${withdrawal_real:,.0f}"
            main_table_data.append(row)

        # Build the plain-language summary card from the accumulated totals
        final_row = main_table_data[-1]
        final_year = current_year + years[-1]
        summary = {
            'starting_btc': f"{starting_bitcoin_stack:,.4f}".rstrip('0').rstrip('.'),
            'withdrawal_year': withdrawal_starting_year,
            'first_withdrawal': f"${first_withdrawal_amount:,.0f}" if first_withdrawal_amount else "$0",
            'first_withdrawal_real': f"${first_withdrawal_real:,.0f}" if first_withdrawal_real is not None else None,
            'total_withdrawn': f"${total_withdrawn:,.0f}",
            'total_withdrawn_real': f"${total_withdrawn_real:,.0f}" if inflation else None,
            'final_year': final_year,
            'ending_principal': final_row['remaining_principal'],
            'ending_btc': final_row['remaining_btc_stack'],
            'depletion_year': depletion_year,
            'inflation': inflation,
        }

        modeled_price_data = [row['modeled_price'] for row in main_table_data]
        remaining_btc_data = [row['remaining_btc_stack'] for row in main_table_data]
        cagr_data = [row['cagr'] for row in main_table_data]
        withdrawal_percentage_data = [row['withdrawal_percentage'] for row in main_table_data]

        # Create the Modeled Price vs Remaining BTC graph
        fig_modeled_price_vs_btc = go.Figure()
        fig_modeled_price_vs_btc.add_trace(
            go.Scatter(x=years, y=modeled_price_data, mode='lines+markers', name='Modeled Price'))
        fig_modeled_price_vs_btc.add_trace(
            go.Scatter(x=years, y=remaining_btc_data, mode='lines+markers', name='Remaining BTC', yaxis='y2'))

        fig_modeled_price_vs_btc.update_layout(
            plot_bgcolor='#020817',
            paper_bgcolor='#020817',
            font=dict(color='#f8fafc'),
            title=dict(
                text="Modeled Price vs Remaining BTC",
                x=0.5,
                xanchor='center',
                yanchor='top',
                font=dict(size=20, color='#f8fafc')
            ),
            xaxis_title="Year",
            xaxis=dict(
                showgrid=False,
                zeroline=False
            ),
            yaxis=dict(
                title="Modeled Price ($)",
                type="log",  # Ensures a linear scale; adjust as needed (e.g., "log" for logarithmic scale)
                showgrid=False,
                zeroline=False
            ),
            yaxis2=dict(
                title='Remaining BTC',
                overlaying='y',
                side='right',
                type="log",
                showgrid=False,
                zeroline=False
            )
        )

        # Update the line color for the "Remaining BTC" series specifically
        for trace in fig_modeled_price_vs_btc.data:
            if trace.name == 'Remaining BTC':
                trace.line.color = '#ff8000'

        # Create the CAGR graph
        fig_cagr = go.Figure()
        fig_cagr.add_trace(go.Scatter(x=years, y=cagr_data, mode='lines+markers', name='CAGR'))
        fig_cagr.update_layout(
            plot_bgcolor='#020817',
            paper_bgcolor='#020817',
            font=dict(color='#f8fafc'),
            title=dict(
                text="CAGR over Years",
                x=0.5,
                xanchor='center',
                yanchor='top',
                font=dict(size=20, color='#f8fafc')
            ),
            xaxis_title="Year",
            xaxis=dict(
                showgrid=False,
                zeroline=False
            ),
            yaxis=dict(
                title="CAGR (%)",
                type="linear",
                showgrid=False,
                zeroline=False
            )
        )

        # Create the Withdrawal Percentage graph
        fig_withdrawal_percentage = go.Figure()
        fig_withdrawal_percentage.add_trace(
            go.Scatter(x=years, y=withdrawal_percentage_data, mode='lines+markers', name='Withdrawal Percentage'))
        fig_withdrawal_percentage.update_layout(
            plot_bgcolor='#020817',
            paper_bgcolor='#020817',
            font=dict(color='#f8fafc'),
            title=dict(
                text="Withdrawal Percentage over Years",
                x=0.5,
                xanchor='center',
                yanchor='top',
                font=dict(size=20, color='#f8fafc')
            ),
            xaxis_title="Year",
            xaxis=dict(
                showgrid=False,
                zeroline=False
            ),
            yaxis=dict(
                title="Withdrawal Percentage (%)",
                type="linear",
                showgrid=False,
                zeroline=False
            )
        )

        # Convert the figures to JSON
        graphJSON_modeled_price_vs_btc = json.dumps(fig_modeled_price_vs_btc, cls=plotly.utils.PlotlyJSONEncoder)
        graphJSON_cagr = json.dumps(fig_cagr, cls=plotly.utils.PlotlyJSONEncoder)
        graphJSON_withdrawal_percentage = json.dumps(fig_withdrawal_percentage, cls=plotly.utils.PlotlyJSONEncoder)

        starting_principal_amount = f"${starting_principal_amount:,.0f}"
        starting_price = f"${starting_price:,.0f}"

        return render_template('index.html', form_data=form_data, models=models, graphJSON_modeled_price_vs_btc=graphJSON_modeled_price_vs_btc,
                               graphJSON_cagr=graphJSON_cagr, graphJSON_withdrawal_percentage=graphJSON_withdrawal_percentage, graphJSON=graphJSON,
                               main_table_data=main_table_data, true_market_mean_starting_price=true_market_mean_starting_price, starting_price=starting_price,
                               starting_principal_amount=starting_principal_amount, current_year=current_year, last_year=last_year,
                               power_law_yearly_prices=power_law_yearly_prices, summary=summary)
    else:
        return render_template('index.html', form_data=form_data, models=models, graphJSON=graphJSON, current_year=current_year,
                               last_year=last_year, true_market_mean_starting_price=true_market_mean_starting_price, power_law_yearly_prices=power_law_yearly_prices)


@app.route('/increment-visit-count', methods=['POST', 'GET'])
def increment_visit_count():
    try:
        # Attempt to open the file and read the current visit count
        with open('visit_count.txt', 'r') as file:
            current_count = int(file.read())
            app.logger.info("Successfully read current count from file.")
    except FileNotFoundError:
        app.logger.error("visit_count.txt file not found. Creating a new one.")
        current_count = 0

    # Increment the visit count
    current_count += 1

    try:
        # Attempt to write the updated count back to the file
        with open('visit_count.txt', 'w') as file:
            file.write(str(current_count))
            app.logger.info("Successfully updated visit count to file.")
    except Exception as e:
        app.logger.error(f"Error writing to file: {e}")

    return 'Visit counted', 200

if __name__ == '__main__':
    # Debug must be opt-in: the Werkzeug debugger allows remote code execution.
    # Enable locally with FLASK_DEBUG=1; production should run via gunicorn/uWSGI.
    app.run(debug=os.environ.get('FLASK_DEBUG') == '1')
