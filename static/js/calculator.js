/*
 * calculator.js — client-side port of the Bitcoin FIRE Calculator model.
 * Ported verbatim from app.py (the former server-side calculation) so output
 * matches the Python implementation exactly. Pure functions, no DOM access.
 * Works in the browser (window.BFC) and in Node (module.exports) for testing.
 */
(function (global) {
  'use strict';

  // Always project a full 30 years forward from the current year, i.e. through
  // current_year + 30 inclusive (31 yearly rows). Model arrays hold 30 values;
  // the final year reuses the last value (the curves have flattened by then).
  var HORIZON = 31;

  // ---- numeric parsing (mirrors clean_numeric_input in app.py) ----
  function cleanNumericInput(value, isPercentage) {
    if (value === null || value === undefined) return null;
    var v = String(value).replace(/%/g, '').replace(/\$/g, '').replace(/,/g, '').trim();
    if (v === '') return null;
    var n = Number(v);              // stricter than parseFloat: "12abc" -> NaN (like Python float())
    if (isNaN(n)) return null;
    return isPercentage ? n / 100 : n;
  }

  // ---- formatting (mirror Python f-strings) ----
  function fmtMoney(x) {                                   // f"${x:,.0f}"
    var r = Math.round(x);
    if (Object.is(r, -0)) r = 0;
    return '$' + r.toLocaleString('en-US');
  }
  function fmtPct1(x) {                                    // f"{x*100:.1f}%"
    return (x * 100).toFixed(1) + '%';
  }
  function fmtBtc(x) {                                     // f"{x:,.8f}"
    var neg = x < 0;
    var parts = Math.abs(x).toFixed(8).split('.');
    parts[0] = Number(parts[0]).toLocaleString('en-US');
    return (neg ? '-' : '') + parts[0] + '.' + parts[1];
  }
  function fmtStack(x) {                                   // f"{x:,.4f}".rstrip('0').rstrip('.')
    var s = x.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    return s.replace(/0+$/, '').replace(/\.$/, '');
  }
  function round4(x) { return Math.round(x * 1e4) / 1e4; } // round(x, 4)

  // ---- model builders (mirror calculate_cagr_range / calculate_withdrawal_model) ----
  function calculateCagrRange(maxCagr, minCagr, years) {
    var rateDecay = Math.pow(minCagr / maxCagr, 1 / (years - 1));
    var out = [];
    for (var i = 0; i < years; i++) out.push(maxCagr * Math.pow(rateDecay, i));
    return out;
  }

  function calculateWithdrawalModel(initialRate, finalRate) {
    var n = 20;
    var rateDecay = Math.pow(finalRate / initialRate, 1 / (n - 1));
    var adjustmentFactor = 0.95;
    var adjustedDecay = 1 - (1 - rateDecay) * adjustmentFactor;
    var arr = [];
    for (var i = 0; i < n; i++) arr.push(initialRate * Math.pow(adjustedDecay, i));
    arr = arr.map(function (p) { return Math.max(round4(p), finalRate); });
    var finalDec = round4(finalRate);
    while (arr.length < HORIZON) arr.push(finalDec);
    return arr; // length HORIZON
  }

  /*
   * compute(inputs, data) -> { rows: [...], summary: {...} }
   * inputs: raw string/number fields from the form.
   * data:   APP_DATA { currentYear, lastYear, trueMarketMean, powerLawYearlyPrices, models, defaultWithdrawalModel }
   */
  function compute(inputs, data) {
    var startingStack = Number(inputs.bitcoinStack);
    var modelNumber = String(inputs.modelNumber);
    var customModelFixed = modelNumber === 'model_fixed';
    var customModelRange = modelNumber === 'model_range';
    var startYear = parseInt(inputs.withdrawalStartingYear, 10);

    var fixedPct = inputs.fixedWithdrawal === 'yes (%)';
    var fixedUsd = inputs.fixedWithdrawal === 'yes ($)';
    var withdrawalModel = inputs.withdrawalModel;
    var maxW = cleanNumericInput(inputs.maxWithdrawal, true);
    var minW = cleanNumericInput(inputs.minWithdrawal, true);
    var userPct = fixedPct ? cleanNumericInput(inputs.withdrawalPercentage, true) : null;
    var userUsd = fixedUsd ? cleanNumericInput(inputs.withdrawalUsd, false) : null;
    var taxes = inputs.taxes ? cleanNumericInput(inputs.taxes, true) : null;
    var inflation = inputs.inflation ? cleanNumericInput(inputs.inflation, true) : null;
    var usdReal = !!inputs.usdReal;                                     // grow fixed $ with inflation
    var capReal = inputs.withdrawalCap ? cleanNumericInput(inputs.withdrawalCap, false) : null;   // max $/yr (today's $)
    var floorReal = inputs.withdrawalFloor ? cleanNumericInput(inputs.withdrawalFloor, false) : null; // min $/yr (today's $)
    if (capReal !== null && floorReal !== null && floorReal > capReal) floorReal = capReal;

    // withdrawal model selection
    var selectedWithdrawalModel = data.defaultWithdrawalModel;
    if (!fixedPct) {
      if (withdrawalModel === 'custom' && maxW !== null && minW !== null) {
        if (maxW < minW) minW = maxW;
        selectedWithdrawalModel = calculateWithdrawalModel(maxW, minW);
      }
    }

    // starting price
    var plp = data.powerLawYearlyPrices[String(data.lastYear)];
    var startingPrice;
    if (modelNumber === '5') startingPrice = plp.Middle;
    else if (modelNumber === '6') startingPrice = plp.Median;
    else if (modelNumber === '7') startingPrice = plp.Bottom;
    else startingPrice = data.trueMarketMean;

    var startingPrincipal = startingStack * startingPrice;
    var remaining = startingPrincipal;
    var modeledPrice = startingPrice;

    // CAGR curve
    var cagrs;
    var asInt = parseInt(modelNumber, 10);
    if (!isNaN(asInt) && data.models[String(asInt)]) {
      cagrs = data.models[String(asInt)];
    } else if (customModelFixed) {
      cagrs = new Array(30).fill(cleanNumericInput(inputs.customModelFixed, true));
    } else if (customModelRange) {
      var mx = cleanNumericInput(inputs.maxCustomModelRange, true);
      var mn = cleanNumericInput(inputs.minCustomModelRange, true);
      if (mx !== null && mn !== null && mx < mn) mn = mx;
      cagrs = calculateCagrRange(mx, mn, HORIZON);
    } else {
      cagrs = new Array(HORIZON).fill(0);
    }

    var yearOffset = startYear - data.currentYear;
    var rows = [];
    var totalWithdrawn = 0, totalReal = 0, depletionYear = null, firstW = null, firstReal = null;
    var withdrawalCount = 0, peakPrice = startingPrice, cumulative = 0;
    var nearTermSum = 0, nearTermCount = 0;   // first 10 drawdown years (realistic average)

    for (var i = 0; i < HORIZON; i++) {
      var cagr = i < cagrs.length ? cagrs[i] : cagrs[cagrs.length - 1];
      modeledPrice += modeledPrice * cagr;
      var portfolioReturn = remaining * cagr;

      // inflation factor for this year (today's $ -> this year's nominal $)
      var infFactor = inflation ? Math.pow(1 + inflation, i) : 1;

      var withdrawalPct, withdrawalAmount, preTax;
      if (i < yearOffset) {
        withdrawalPct = 0; withdrawalAmount = 0; preTax = 0;
      } else if (fixedUsd) {
        // optionally keep the fixed $ constant in today's dollars (grow with inflation)
        withdrawalAmount = (usdReal && inflation) ? userUsd * infFactor : userUsd;
        preTax = withdrawalAmount;
        var eff = remaining + portfolioReturn;
        if (taxes) {
          var gross = withdrawalAmount / (1 - taxes);
          withdrawalPct = eff > 0 ? gross / eff : 0;
        } else {
          withdrawalPct = eff > 0 ? withdrawalAmount / eff : 0;
        }
      } else if (fixedPct) {
        withdrawalPct = userPct;
        preTax = (remaining + portfolioReturn) * withdrawalPct;
        withdrawalAmount = taxes ? preTax * (1 - taxes) : preTax;
      } else {
        var idx = Math.min(i - yearOffset, selectedWithdrawalModel.length - 1);
        withdrawalPct = selectedWithdrawalModel[idx];
        preTax = (remaining + portfolioReturn) * withdrawalPct;
        withdrawalAmount = taxes ? preTax * (1 - taxes) : preTax;
      }

      // Optional cap/floor on the yearly withdrawal, expressed in today's $
      // (grows with inflation). Scales the gross (principal) draw proportionally.
      if (i >= yearOffset && (capReal !== null || floorReal !== null)) {
        var limited = withdrawalAmount;
        if (capReal !== null) limited = Math.min(limited, capReal * infFactor);
        if (floorReal !== null) limited = Math.max(limited, floorReal * infFactor);
        if (limited !== withdrawalAmount) {
          var ratio = withdrawalAmount !== 0 ? limited / withdrawalAmount : 0;
          preTax = withdrawalAmount !== 0 ? preTax * ratio : limited;
          withdrawalAmount = limited;
          var base = remaining + portfolioReturn;
          withdrawalPct = base > 0 ? preTax / base : 0;
        }
      }

      remaining = remaining + portfolioReturn - preTax;
      var remainingBtc = modeledPrice !== 0 ? remaining / modeledPrice : 0;
      var totalValue = preTax + remaining;

      var withdrawalReal = withdrawalAmount / infFactor;
      cumulative += withdrawalAmount;

      var depleted = remaining <= 0;
      if (depleted && depletionYear === null) depletionYear = data.currentYear + i;

      if (modeledPrice > peakPrice) peakPrice = modeledPrice;
      if (withdrawalAmount) {
        totalWithdrawn += withdrawalAmount;
        totalReal += withdrawalReal;
        withdrawalCount++;
        if (nearTermCount < 10) { nearTermSum += withdrawalAmount; nearTermCount++; }
        if (firstW === null) { firstW = withdrawalAmount; firstReal = withdrawalReal; }
      }

      rows.push({
        year: data.currentYear + i,
        cagr: fmtPct1(cagr),
        modeledPrice: fmtMoney(modeledPrice),
        withdrawalPercentage: fmtPct1(withdrawalPct),
        portfolioReturn: fmtMoney(portfolioReturn),
        withdrawalAmount: fmtMoney(withdrawalAmount),
        withdrawalReal: inflation ? fmtMoney(withdrawalReal) : null,
        cumulative: fmtMoney(cumulative),
        remainingPrincipal: fmtMoney(remaining),
        remainingBtc: fmtBtc(remainingBtc),
        totalValue: fmtMoney(totalValue),
        depleted: depleted,
        // raw values for charts
        _modeledPrice: modeledPrice,
        _remainingBtc: remainingBtc,
        _cagr: cagr * 100,
        _withdrawalPct: withdrawalPct * 100
      });
    }

    var finalRow = rows[rows.length - 1];
    var summary = {
      startingBtc: fmtStack(startingStack),
      withdrawalYear: startYear,
      firstWithdrawal: firstW !== null ? fmtMoney(firstW) : '$0',
      firstWithdrawalReal: firstReal !== null ? fmtMoney(firstReal) : null,
      totalWithdrawn: fmtMoney(totalWithdrawn),
      totalWithdrawnReal: inflation ? fmtMoney(totalReal) : null,
      finalYear: data.currentYear + (HORIZON - 1),
      endingPrincipal: finalRow.remainingPrincipal,
      endingBtc: finalRow.remainingBtc,
      depletionYear: depletionYear,
      inflation: inflation,
      startingPrice: fmtMoney(startingPrice),
      startingPrincipal: fmtMoney(startingPrincipal),
      avgWithdrawal: fmtMoney(nearTermCount ? nearTermSum / nearTermCount : 0),
      avgWithdrawalYears: nearTermCount,
      endingValue: finalRow.remainingPrincipal,
      peakPrice: fmtMoney(peakPrice)
    };

    return { rows: rows, summary: summary };
  }

  var BFC = {
    cleanNumericInput: cleanNumericInput,
    calculateCagrRange: calculateCagrRange,
    calculateWithdrawalModel: calculateWithdrawalModel,
    compute: compute,
    fmtMoney: fmtMoney, fmtPct1: fmtPct1, fmtBtc: fmtBtc, fmtStack: fmtStack
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BFC;
  else global.BFC = BFC;
})(typeof window !== 'undefined' ? window : this);
