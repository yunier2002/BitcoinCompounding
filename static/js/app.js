/* app.js — UI wiring & rendering for the Bitcoin FIRE Calculator.
   Math lives in calculator.js (window.BFC); static model data in refdata.js
   (window.BFC_REFDATA); the volatile True Market Mean comes from /api/data with a
   last-known fallback. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var lastResult = null;

  var REF = window.BFC_REFDATA || { models: {}, powerLawYearlyPrices: {}, defaultWithdrawalModel: [], fallback: { trueMarketMean: 78024 } };
  // Inside a downloaded offline copy, the volatile value is baked in (no network).
  var OFFLINE = window.BFC_OFFLINE_DATA || null;
  var vol = { tmm: (OFFLINE && OFFLINE.trueMarketMean) || REF.fallback.trueMarketMean };
  // currentYear comes from the client clock — always correct, no rebuild ever needed.
  function buildData() {
    var cy = new Date().getFullYear();
    return {
      currentYear: cy, lastYear: cy - 1,
      trueMarketMean: vol.tmm,
      models: REF.models, powerLawYearlyPrices: REF.powerLawYearlyPrices,
      defaultWithdrawalModel: REF.defaultWithdrawalModel
    };
  }
  var DATA = buildData();

  // input id -> short URL param key
  var PARAM_MAP = {
    bitcoin_stack: 'btc', model_number: 'model', custom_model_fixed: 'cf',
    max_custom_model_range: 'cmax', min_custom_model_range: 'cmin',
    withdrawal_starting_year: 'year', fixed_withdrawal: 'fixed',
    withdrawal_percentage: 'wp', withdrawal_usd: 'wu', withdrawal_model: 'wm',
    max_withdrawal: 'wmax', min_withdrawal: 'wmin', taxes: 'tax', inflation: 'infl',
    usd_real: 'real', withdrawal_cap: 'cap', withdrawal_floor: 'floor'
  };

  function readInputs() {
    return {
      bitcoinStack: $('bitcoin_stack').value,
      modelNumber: $('model_number').value,
      customModelFixed: $('custom_model_fixed').value,
      maxCustomModelRange: $('max_custom_model_range').value,
      minCustomModelRange: $('min_custom_model_range').value,
      withdrawalStartingYear: $('withdrawal_starting_year').value,
      fixedWithdrawal: $('fixed_withdrawal').value,
      withdrawalPercentage: $('withdrawal_percentage').value,
      withdrawalUsd: $('withdrawal_usd').value,
      withdrawalModel: $('withdrawal_model').value,
      maxWithdrawal: $('max_withdrawal').value,
      minWithdrawal: $('min_withdrawal').value,
      taxes: $('taxes').value,
      inflation: $('inflation').value,
      usdReal: $('usd_real').checked,
      withdrawalCap: $('withdrawal_cap').value,
      withdrawalFloor: $('withdrawal_floor').value
    };
  }

  // ---------- validation ----------
  function markField(inputEl, invalid) {
    var f = inputEl.closest('.field');
    if (f) f.classList.toggle('is-invalid', invalid);
  }
  function clearErrors() {
    document.querySelectorAll('.field.is-invalid').forEach(function (f) { f.classList.remove('is-invalid'); });
    var le = $('limitsError'); if (le) le.classList.add('hidden');
  }
  function num(v, pct) { return BFC.cleanNumericInput(v, pct); }

  function validate() {
    clearErrors();
    var ok = true;
    var model = $('model_number').value;
    var fixed = $('fixed_withdrawal').value;
    var wm = $('withdrawal_model').value;

    var stack = num($('bitcoin_stack').value, false);
    if (stack === null || stack <= 0) { markField($('bitcoin_stack'), true); ok = false; }

    if (model === 'model_fixed') {
      if (num($('custom_model_fixed').value, true) === null) { markField($('custom_model_fixed'), true); ok = false; }
    } else if (model === 'model_range') {
      if (num($('max_custom_model_range').value, true) === null) { markField($('max_custom_model_range'), true); ok = false; }
      if (num($('min_custom_model_range').value, true) === null) { markField($('min_custom_model_range'), true); ok = false; }
    }

    if (fixed === 'yes (%)') {
      if (num($('withdrawal_percentage').value, true) === null) { markField($('withdrawal_percentage'), true); ok = false; }
    } else if (fixed === 'yes ($)') {
      if (num($('withdrawal_usd').value, false) === null) { markField($('withdrawal_usd'), true); ok = false; }
    } else if (wm === 'custom') {
      if (num($('max_withdrawal').value, true) === null) { markField($('max_withdrawal'), true); ok = false; }
      if (num($('min_withdrawal').value, true) === null) { markField($('min_withdrawal'), true); ok = false; }
    }

    if ($('taxes').value && num($('taxes').value, true) === null) { markField($('taxes'), true); ok = false; }
    if ($('inflation').value && num($('inflation').value, true) === null) { markField($('inflation'), true); ok = false; }
    var capV = num($('withdrawal_cap').value, false);
    var floorV = num($('withdrawal_floor').value, false);
    if ($('withdrawal_cap').value && capV === null) { markField($('withdrawal_cap'), true); ok = false; }
    if ($('withdrawal_floor').value && floorV === null) { markField($('withdrawal_floor'), true); ok = false; }
    if (capV !== null && floorV !== null && capV < floorV) {
      markField($('withdrawal_cap'), true); markField($('withdrawal_floor'), true);
      $('limitsError').classList.remove('hidden');
      ok = false;
    }
    return ok;
  }

  // ---------- conditional fields ----------
  function syncConditional() {
    var model = $('model_number').value;
    var fixed = $('fixed_withdrawal').value;
    var wm = $('withdrawal_model').value;

    $('field-fixedcagr').classList.toggle('hidden', model !== 'model_fixed');
    $('field-rangecagr').classList.toggle('hidden', model !== 'model_range');

    $('field-wpct').classList.toggle('hidden', fixed !== 'yes (%)');
    $('field-wusd').classList.toggle('hidden', fixed !== 'yes ($)');
    $('field-wmodel').classList.toggle('hidden', fixed !== 'no');
    $('field-wcustom').classList.toggle('hidden', !(fixed === 'no' && wm === 'custom'));
  }

  function setSegActive(segId, val) {
    document.querySelectorAll('#' + segId + ' button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.val === val);
    });
  }

  // reflect a model id in the cards + advanced UI
  function setModelUI(model) {
    $('model_number').value = model;
    var isCustom = (model === 'model_fixed' || model === 'model_range');
    document.querySelectorAll('.model-card').forEach(function (c) {
      c.classList.toggle('active', !isCustom && c.dataset.model === model);
    });
    if (isCustom) {
      $('advancedBox').classList.remove('hidden');
      setSegActive('seg-advanced', model);
    } else {
      setSegActive('seg-advanced', '');
    }
    syncConditional();
  }

  // ---------- rendering ----------
  var COLS = [
    { k: 'year', label: 'Year', tip: '' },
    { k: 'cagr', label: 'CAGR', tip: 'Compound Annual Growth Rate used that year.' },
    { k: 'modeledPrice', label: 'Modeled Price', tip: 'Projected BTC price at year end based on the CAGR.' },
    { k: 'withdrawalPercentage', label: 'Withdrawal %', tip: 'Percent of the portfolio withdrawn that year.' },
    { k: 'portfolioReturn', label: 'Portfolio Return', tip: 'Yearly portfolio growth from the CAGR.' },
    { k: 'withdrawalAmount', label: 'Withdrawal', tip: 'Amount withdrawn, after taxes if specified.' },
    { k: 'withdrawalReal', label: "Today's $", tip: "Withdrawal in today's dollars after inflation.", inflationOnly: true },
    { k: 'cumulative', label: 'Cumulative', tip: 'Running total of everything withdrawn so far.' },
    { k: 'remainingPrincipal', label: 'Remaining Principal', tip: 'Portfolio value left after growth, withdrawal and taxes.' },
    { k: 'remainingBtc', label: 'Remaining BTC', tip: 'Bitcoin remaining at the modeled price.' },
    { k: 'totalValue', label: 'Total Value', tip: 'Value if no withdrawal had been taken (for comparison).' }
  ];

  function activeCols(hasInflation) {
    return COLS.filter(function (c) { return !c.inflationOnly || hasInflation; });
  }

  function renderTable(rows, hasInflation) {
    var cols = activeCols(hasInflation);
    var head = '<tr>' + cols.map(function (c) {
      var t = c.tip ? ' title="' + c.tip + '"' : '';
      var cls = 'col-th' + (c.tip ? ' has-tip' : '');
      return '<th class="' + cls + '"' + t + '><span class="th-label">' + c.label + '</span></th>';
    }).join('') + '</tr>';
    $('resultsHead').innerHTML = head;

    var body = rows.map(function (r) {
      var tds = cols.map(function (c) { return '<td>' + (r[c.k] == null ? '' : r[c.k]) + '</td>'; }).join('');
      return '<tr class="' + (r.depleted ? 'depleted' : '') + '">' + tds + '</tr>';
    }).join('');
    $('resultsBody').innerHTML = body;

    // mobile stacked cards
    $('yearCards').innerHTML = rows.map(function (r) {
      var rowsHtml = cols.filter(function (c) { return c.k !== 'year' && c.k !== 'modeledPrice'; }).map(function (c) {
        return '<div class="yc-row"><span class="yc-k">' + c.label + '</span><span class="yc-v">' + (r[c.k] == null ? '' : r[c.k]) + '</span></div>';
      }).join('');
      return '<div class="year-card ' + (r.depleted ? 'depleted' : '') + '">' +
        '<div class="yc-head"><span class="yc-year">' + r.year + (r.depleted ? ' <span class="badge">DEPLETED</span>' : '') + '</span>' +
        '<span class="yc-price">' + r.modeledPrice + '</span></div>' +
        '<div class="yc-grid">' + rowsHtml + '</div></div>';
    }).join('');
  }

  function renderSummary(s, inputs) {
    var line, warn = false;
    if (s.depletionYear) {
      warn = true;
      line = 'Starting with <strong>' + s.startingBtc + ' BTC</strong> and withdrawing from <strong>' +
        s.withdrawalYear + '</strong>, your first-year withdrawal is <strong>' + s.firstWithdrawal +
        '</strong> — but at this rate the portfolio is <strong>depleted by ' + s.depletionYear + '</strong>.';
    } else {
      line = 'Starting with <strong>' + s.startingBtc + ' BTC</strong> and withdrawing from <strong>' +
        s.withdrawalYear + '</strong>, your first-year withdrawal is <strong>' + s.firstWithdrawal +
        '</strong>; the portfolio lasts through <strong>' + s.finalYear + '</strong>.';
    }
    var el = $('summaryLine');
    el.innerHTML = line;
    el.classList.toggle('warn', warn);

    var runway = s.finalYear - s.withdrawalYear;
    var kpis = [
      { cls: 'accent', label: 'First-year withdrawal', value: s.firstWithdrawal,
        meta: 'in ' + s.withdrawalYear + (s.firstWithdrawalReal ? ' &middot; ' + s.firstWithdrawalReal + " today" : '') },
      { cls: '', label: 'Avg yearly withdrawal', value: s.avgWithdrawal,
        meta: 'first ' + (s.avgWithdrawalYears || 0) + ' drawdown years (near-term)' },
      { cls: '', label: 'Total withdrawn', value: s.totalWithdrawn,
        meta: s.withdrawalYear + '–' + s.finalYear + (s.totalWithdrawnReal ? ' &middot; ' + s.totalWithdrawnReal + " today" : '') },
      s.depletionYear
        ? { cls: 'danger', label: 'Portfolio depletes', value: String(s.depletionYear), meta: 'lower the withdrawal to extend it' }
        : { cls: 'success', label: 'Lasts through', value: String(s.finalYear), meta: runway + ' years of runway' },
      { cls: '', label: 'Ending stack', value: s.endingBtc + ' BTC', meta: 'BTC left after final year' },
      { cls: '', label: 'Ending value', value: s.endingValue, meta: 'USD left in ' + s.finalYear }
    ];
    $('kpis').innerHTML = kpis.map(function (k) {
      return '<div class="kpi ' + k.cls + '"><div class="kpi-label">' + k.label + '</div>' +
        '<div class="kpi-value">' + k.value + '</div><div class="kpi-meta">' + k.meta + '</div></div>';
    }).join('');

    var plModels = { '5': true, '6': true, '7': true };
    var isPL = plModels[inputs.modelNumber];
    var why = isPL
      ? "Starting price is the <strong>modeled end-of-" + DATA.lastYear + " Power Law price</strong> — not today's volatile spot price."
      : "Starting price is Bitcoin's <strong>True Market Mean</strong> — a volatility-smoothed fair value, not today's volatile spot price.";
    $('startingNote').innerHTML =
      '<div class="sc-icon">&#9678;</div>' +
      '<div class="sc-body">' +
        '<div class="sc-label">Starting point</div>' +
        '<div class="sc-value">' + s.startingPrincipal +
          ' <span class="sc-mult">= ' + inputs.bitcoinStack + ' BTC &times; ' + s.startingPrice + '</span></div>' +
        '<div class="sc-why">' + why + ' <a href="#eduPanel" class="sc-link" data-edu>Why this?</a></div>' +
      '</div>';

    $('tableHint').innerHTML = (s.depletionYear ? '⚠ depletes ' + s.depletionYear : 'lasts through ' + s.finalYear) +
      (s.inflation ? ' &middot; inflation-adjusted column shown' : '');
  }

  // ---------- charts ----------
  function chartTheme() {
    var light = document.body.classList.contains('light');
    return {
      bg: light ? '#ffffff' : '#020817',
      font: light ? '#0b1424' : '#f8fafc',
      grid: light ? '#e5e7eb' : '#1e293b'
    };
  }
  function baseLayout() {
    var t = chartTheme();
    return {
      paper_bgcolor: t.bg, plot_bgcolor: t.bg,
      font: { color: t.font, family: 'Inter, sans-serif', size: 11 },
      margin: { l: 60, r: 50, t: 10, b: 36 },
      legend: { orientation: 'h', y: 1.14, x: 0, font: { size: 10 } },
      xaxis: { gridcolor: t.grid, zeroline: false, linecolor: t.grid },
      yaxis: { gridcolor: t.grid, zeroline: false, linecolor: t.grid }
    };
  }
  function renderCharts(rows) {
    if (typeof Plotly === 'undefined') return;
    var cfg = { displayModeBar: false, responsive: true };
    var ORANGE = '#ff8000', BLUE = '#38bdf8', AMBER = '#ffb84d';
    var years = rows.map(function (r) { return r.year; });
    var price = rows.map(function (r) { return r._modeledPrice; });
    var btc = rows.map(function (r) { return r._remainingBtc; });

    Plotly.newPlot('chartMain', [
      { x: years, y: price, name: 'Modeled Price ($)', mode: 'lines+markers', line: { color: ORANGE, width: 3 }, marker: { size: 4 }, yaxis: 'y' },
      { x: years, y: btc, name: 'Remaining BTC', mode: 'lines+markers', line: { color: BLUE, width: 3 }, marker: { size: 4 }, yaxis: 'y2' }
    ], Object.assign(baseLayout(), {
      yaxis: Object.assign(baseLayout().yaxis, { title: 'Price ($)', type: 'log' }),
      yaxis2: { overlaying: 'y', side: 'right', gridcolor: 'transparent', title: 'BTC', color: BLUE, zeroline: false }
    }), cfg);

    Plotly.newPlot('chartCagr', [{
      x: years, y: rows.map(function (r) { return r._cagr; }), mode: 'lines+markers',
      line: { color: ORANGE, width: 2.5, shape: 'spline' }, marker: { size: 3 }, name: 'CAGR %'
    }], Object.assign(baseLayout(), { showlegend: false }), cfg);

    Plotly.newPlot('chartWd', [{
      x: years, y: rows.map(function (r) { return r._withdrawalPct; }), mode: 'lines+markers',
      line: { color: AMBER, width: 2.5, shape: 'spline' }, marker: { size: 3 }, name: 'Withdrawal %'
    }], Object.assign(baseLayout(), { showlegend: false }), cfg);
  }

  // ---------- all-7-models slope chart (in the Compare panel) ----------
  var modelsChartDrawn = false;
  function renderModelsChart() {
    if (typeof Plotly === 'undefined' || !DATA.models) return;
    if (!$('modelsChart')) return;
    var years = [];
    for (var y = 0; y < 30; y++) years.push(DATA.currentYear + y);
    var warm = ['#ff8000', '#ffa64d', '#ffc285', '#ffd9b0'];   // models 1-4 (CAGR)
    var cool = ['#38bdf8', '#7dd3fc', '#a5e0ff'];              // models 5-7 (Power Law)
    var traces = [];
    for (var m = 1; m <= 7; m++) {
      var arr = DATA.models[String(m)];
      if (!arr) continue;
      traces.push({
        x: years, y: arr.map(function (v) { return v * 100; }),
        mode: 'lines', name: 'Model ' + m + (m === 6 ? ' (default)' : ''),
        line: { color: m <= 4 ? warm[m - 1] : cool[m - 5], width: m === 6 ? 3.5 : 2,
                dash: m <= 4 ? 'solid' : 'dot' }
      });
    }
    var layout = Object.assign(baseLayout(), {
      yaxis: Object.assign(baseLayout().yaxis, { title: 'CAGR (%)' }),
      legend: { orientation: 'h', y: 1.16, x: 0, font: { size: 10 } },
      margin: { l: 50, r: 20, t: 10, b: 34 }
    });
    Plotly.newPlot('modelsChart', traces, layout, { displayModeBar: false, responsive: true });
    modelsChartDrawn = true;
  }

  // ---------- main calc ----------
  function runCalculation() {
    if (!validate()) return false;
    var inputs = readInputs();
    var result = BFC.compute(inputs, DATA);
    lastResult = { result: result, inputs: inputs };
    var hasInflation = !!result.summary.inflation;
    renderSummary(result.summary, inputs);
    renderTable(result.rows, hasInflation);
    renderCharts(result.rows);
    updateUrl(inputs);
    return true;
  }

  // ---------- shareable URL ----------
  function updateUrl(inputs) {
    var params = new URLSearchParams();
    var fieldVals = {
      bitcoin_stack: inputs.bitcoinStack, model_number: inputs.modelNumber,
      custom_model_fixed: inputs.customModelFixed, max_custom_model_range: inputs.maxCustomModelRange,
      min_custom_model_range: inputs.minCustomModelRange, withdrawal_starting_year: inputs.withdrawalStartingYear,
      fixed_withdrawal: inputs.fixedWithdrawal, withdrawal_percentage: inputs.withdrawalPercentage,
      withdrawal_usd: inputs.withdrawalUsd, withdrawal_model: inputs.withdrawalModel,
      max_withdrawal: inputs.maxWithdrawal, min_withdrawal: inputs.minWithdrawal,
      taxes: inputs.taxes, inflation: inputs.inflation,
      usd_real: inputs.usdReal ? '1' : '', withdrawal_cap: inputs.withdrawalCap, withdrawal_floor: inputs.withdrawalFloor
    };
    Object.keys(PARAM_MAP).forEach(function (id) {
      var v = fieldVals[id];
      if (v !== undefined && v !== null && String(v).trim() !== '') params.set(PARAM_MAP[id], v);
    });
    history.replaceState(null, '', location.pathname + '?' + params.toString());
  }

  function applyUrlParams() {
    var params = new URLSearchParams(location.search);
    if (Array.from(params.keys()).length === 0) return;
    Object.keys(PARAM_MAP).forEach(function (id) {
      var key = PARAM_MAP[id];
      if (params.has(key)) {
        var el = $(id);
        if (!el) return;
        if (el.type === 'checkbox') el.checked = params.get(key) === '1';
        else el.value = params.get(key);
      }
    });
    // reflect hidden-driven UI
    setModelUI($('model_number').value);
    setSegActive('seg-fixed', $('fixed_withdrawal').value);
    setSegActive('seg-wmodel', $('withdrawal_model').value);
    syncConditional();
  }

  // ---------- export CSV ----------
  function exportCsv() {
    if (!lastResult) return;
    var hasInflation = !!lastResult.result.summary.inflation;
    var cols = activeCols(hasInflation);
    var rows = [cols.map(function (c) { return c.label; })];
    lastResult.result.rows.forEach(function (r) {
      rows.push(cols.map(function (c) { return r[c.k] == null ? '' : r[c.k]; }));
    });
    var csv = rows.map(function (row) {
      return row.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
    var link = document.createElement('a');
    link.href = encodeURI('data:text/csv;charset=utf-8,' + csv);
    link.download = 'BitcoinFireExport.csv';
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
  }

  // ---------- theme ----------
  function applyTheme(theme) {
    document.body.classList.toggle('light', theme === 'light');
    $('themeIcon').innerHTML = theme === 'light' ? '&#9728;' : '&#9789;';
    if (lastResult) renderCharts(lastResult.result.rows);
    if (modelsChartDrawn) renderModelsChart();
  }

  // ---------- toast ----------
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  // True when running inside a downloaded offline copy (assets are inlined, so
  // there is no external app.js <script src>). Used to disable re-download.
  function isOfflineCopy() { return !document.querySelector('script[src*="app.js"]'); }

  // ---------- offline download ----------
  function assetUrl(rel) {
    var s = document.querySelector('script[src*="' + rel + '"]') || document.querySelector('link[href*="' + rel + '"]');
    return s ? (s.src || s.href) : rel;
  }

  function blobToDataUri(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }
  function downloadOffline(btn) {
    btn.disabled = true; toast('Building offline copy…');
    var urls = ['refdata.js', 'calculator.js', 'app.js', 'styles.css', 'plotly-2.35.2.min.js'].map(assetUrl);
    Promise.all([
      Promise.all(urls.map(function (u) { return fetch(u).then(function (r) { return r.text(); }); })),
      fetch('/static/logo.png').then(function (r) { return r.blob(); }).then(blobToDataUri).catch(function () { return null; })
    ]).then(function (res) {
      var parts = res[0], logoData = res[1];
      var ref = parts[0], calc = parts[1], appjs = parts[2], css = parts[3], plotly = parts[4];
      function jsBlock(src) { return '<script>' + src.replace(/<\/script/gi, '<\\/script') + '<\/script>'; }
      function cssBlock(src) { return '<style>' + src.replace(/<\/style/gi, '<\\/style') + '<\/style>'; }
      // Bake the current True Market Mean so the offline copy never tries (and fails) to fetch.
      var baked = '<script>window.BFC_OFFLINE_DATA = ' + JSON.stringify({ trueMarketMean: vol.tmm }) + ';<\/script>';
      var html = document.documentElement.outerHTML
        .replace(/<link[^>]*styles\.css[^>]*>/, function () { return cssBlock(css); })
        .replace(/<script[^>]*plotly-2\.35\.2\.min\.js[^>]*><\/script>/, function () { return jsBlock(plotly); })
        .replace(/<script[^>]*refdata\.js[^>]*><\/script>/, function () { return baked + jsBlock(ref); })
        .replace(/<script[^>]*calculator\.js[^>]*><\/script>/, function () { return jsBlock(calc); })
        .replace(/<script[^>]*app\.js[^>]*><\/script>/, function () { return jsBlock(appjs); });
      if (logoData) html = html.split('/static/logo.png').join(logoData);   // inline the logo
      var blob = new Blob(['<!DOCTYPE html>\n' + html], { type: 'text/html' });
      var link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'bitcoin-fire-calculator.html';
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 4000);
      toast('Saved! Open the file anytime — works offline.');
    }).catch(function () {
      toast('Could not build the offline copy.');
    }).finally(function () { btn.disabled = false; });
  }

  // ---------- dynamic UI populated from DATA (stays correct with no rebuild) ----------
  function fmtUsd(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function populateYearDropdown() {
    var sel = $('withdrawal_starting_year'); if (!sel) return;
    var cur = sel.value, html = '';
    for (var y = DATA.currentYear; y < DATA.currentYear + 30; y++) html += '<option value="' + y + '">' + y + '</option>';
    sel.innerHTML = html;
    if (cur) sel.value = cur;
  }
  function populateCompareTable() {
    var tb = $('compareBody'); if (!tb) return;
    var html = '';
    for (var i = 0; i < 30; i++) {
      html += '<tr><td>' + (DATA.currentYear + i) + '</td>';
      for (var m = 1; m <= 7; m++) {
        var arr = DATA.models[String(m)] || [];
        html += '<td>' + (arr[i] != null ? (arr[i] * 100).toFixed(1) : '0.0') + '%</td>';
      }
      html += '</tr>';
    }
    tb.innerHTML = html;
  }
  function populateStaticText() {
    var plp = DATA.powerLawYearlyPrices[String(DATA.lastYear)] || {};
    var set = function (id, v) { var el = $(id); if (el) el.textContent = v; };
    set('edu-tmm', DATA.trueMarketMean ? fmtUsd(DATA.trueMarketMean) : 'N/A');
    set('edu-lastyear', DATA.lastYear);
    set('edu-pl-middle', plp.Middle ? fmtUsd(plp.Middle) : '—');
    set('edu-pl-median', plp.Median ? fmtUsd(plp.Median) : '—');
    set('edu-pl-bottom', plp.Bottom ? fmtUsd(plp.Bottom) : '—');
    set('footer-year', DATA.currentYear);
  }
  function populateDynamicUI() { populateYearDropdown(); populateCompareTable(); populateStaticText(); }

  // ---------- runtime data: live True Market Mean via /api/data (with fallback) ----------
  function fetchJson(url, ms) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 5000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
      if (t) clearTimeout(t);
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }, function (e) { if (t) clearTimeout(t); throw e; });
  }
  function applyVolatile() { DATA = buildData(); populateDynamicUI(); runCalculation(); }
  function refreshData() {
    fetchJson('/api/data', 5000).then(function (d) {
      if (d && typeof d.trueMarketMean === 'number' && d.trueMarketMean > 0) { vol.tmm = d.trueMarketMean; applyVolatile(); }
    }).catch(function () {});
  }

  // ---------- wire up ----------
  function init() {
    // model cards
    document.querySelectorAll('.model-card').forEach(function (card) {
      function pick() { setModelUI(card.dataset.model); runCalculation(); }
      card.addEventListener('click', pick);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
    // advanced toggle
    $('advancedToggle').addEventListener('click', function () { $('advancedBox').classList.toggle('hidden'); });
    // advanced segmented (custom CAGR)
    document.querySelectorAll('#seg-advanced button').forEach(function (b) {
      b.addEventListener('click', function () { setModelUI(b.dataset.val); runCalculation(); });
    });
    // fixed-withdrawal segmented
    document.querySelectorAll('#seg-fixed button').forEach(function (b) {
      b.addEventListener('click', function () {
        $('fixed_withdrawal').value = b.dataset.val; setSegActive('seg-fixed', b.dataset.val);
        syncConditional(); runCalculation();
      });
    });
    // withdrawal-model segmented
    document.querySelectorAll('#seg-wmodel button').forEach(function (b) {
      b.addEventListener('click', function () {
        $('withdrawal_model').value = b.dataset.val; setSegActive('seg-wmodel', b.dataset.val);
        syncConditional(); runCalculation();
      });
    });

    $('calcForm').addEventListener('submit', function (e) { e.preventDefault(); runCalculation(); });
    // Recalculate when any field is committed (text blur, select/checkbox change).
    $('calcForm').addEventListener('change', function () { runCalculation(); });
    // Clear a field's red error as soon as the user edits it (re-validated on calc).
    $('calcForm').addEventListener('input', function (e) {
      var f = e.target.closest && e.target.closest('.field');
      if (f) f.classList.remove('is-invalid');
      if (e.target.id === 'withdrawal_cap' || e.target.id === 'withdrawal_floor') {
        var le = $('limitsError'); if (le) le.classList.add('hidden');
      }
    });
    // "Why this?" in the starting-point card opens + scrolls to the education panel
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-edu]');
      if (!a) return;
      e.preventDefault();
      var edu = $('eduPanel');
      if (edu) { edu.open = true; edu.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
    $('exportBtn').addEventListener('click', exportCsv);
    $('shareBtn').addEventListener('click', function () {
      var copy = navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject();
      Promise.resolve(copy).then(function () { toast('Link copied — it contains your inputs.'); })
        .catch(function () { toast('Copy this page URL to share.'); });
    });
    $('downloadBtn').addEventListener('click', function () { downloadOffline(this); });
    // draw the all-models slope chart the first time the Compare panel is opened
    var cmp = $('comparePanel');
    if (cmp) cmp.addEventListener('toggle', function () { if (cmp.open) renderModelsChart(); });
    $('themeBtn').addEventListener('click', function () {
      var next = document.body.classList.contains('light') ? 'dark' : 'light';
      localStorage.setItem('bfc-theme', next); applyTheme(next);
    });

    // initial theme + dynamic UI, then state from URL (or defaults), then calculate
    applyTheme(localStorage.getItem('bfc-theme') || 'dark');
    populateDynamicUI();           // build year dropdown, compare table, education text
    applyUrlParams();
    runCalculation();              // instant first render with baked/fallback data — no spinner

    if (isOfflineCopy()) {
      var db = $('downloadBtn'); if (db) db.style.display = 'none';   // offline copy can't re-fetch
    } else {
      refreshData();              // pull the live True Market Mean on demand, then re-render
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
