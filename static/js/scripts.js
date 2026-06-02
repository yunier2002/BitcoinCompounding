// ---- Conditional form fields -------------------------------------------------
$(document).ready(function () {
    function toggleWithdrawalOptions() {
        var fixedWithdrawal = $('#fixed_withdrawal').val();
        $('#withdrawal_model_container').toggle(fixedWithdrawal === 'no');
        $('#withdrawal_percentage_container').toggle(fixedWithdrawal === 'yes (%)');
        $('#withdrawal_usd_container').toggle(fixedWithdrawal === 'yes ($)');

        $('#withdrawal_percentage').attr('required', fixedWithdrawal === 'yes (%)');
        $('#withdrawal_usd').attr('required', fixedWithdrawal === 'yes ($)');

        toggleCustomWithdrawalOptions();
    }

    function toggleCustomWithdrawalOptions() {
        var fixedWithdrawal = $('#fixed_withdrawal').val();
        var withdrawalModel = $('#withdrawal_model').val();
        var showCustomOptions = withdrawalModel === 'custom' && fixedWithdrawal === 'no';
        $('#custom_withdrawal_options').toggle(showCustomOptions);
        $('#max_withdrawal, #min_withdrawal').attr('required', showCustomOptions);
    }

    function toggleModelOptions() {
        var modelNumber = $('#model_number').val();
        $('#custom_model_fixed_container').toggle(modelNumber === 'model_fixed');
        $('#custom_model_range_options').toggle(modelNumber === 'model_range');
        $('#custom_model_fixed').attr('required', modelNumber === 'model_fixed');
        $('#max_custom_model_range, #min_custom_model_range').attr('required', modelNumber === 'model_range');
    }

    $('#fixed_withdrawal').change(toggleWithdrawalOptions);
    $('#withdrawal_model').change(toggleCustomWithdrawalOptions);
    $('#model_number').change(toggleModelOptions);

    // Set the correct initial state on page load
    toggleWithdrawalOptions();
    toggleModelOptions();

    // Activate Bootstrap tooltips
    $('[data-toggle="tooltip"]').tooltip();
});

// ---- Logo sizing -------------------------------------------------------------
$(document).ready(function () {
    function adjustLogoSize() {
        var formWidth = $('.form-control').first().width();
        $('.logo').css('max-width', formWidth + 50);
    }
    adjustLogoSize();
    $(window).resize(adjustLogoSize);
});

// ---- CSV export --------------------------------------------------------------
function exportToCsv(filename, rows) {
    var processRow = function (row) {
        return row.map(function (element) {
            return '"' + element.toString().replace(/"/g, '""') + '"';
        }).join(',');
    };

    var csvContent = "data:text/csv;charset=utf-8,";
    csvContent += rows.map(processRow).join("\n");

    var link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

document.addEventListener('DOMContentLoaded', function () {
    var exportButton = document.getElementById("exportButton");
    if (!exportButton) return;
    exportButton.addEventListener("click", function () {
        var table = document.getElementById("dataTable");
        if (!table) return;
        var rows = [];
        rows.push(Array.from(table.querySelectorAll('thead th')).map(function (th) { return th.textContent; }));
        table.querySelectorAll('tbody tr').forEach(function (tr) {
            rows.push(Array.from(tr.cells).map(function (td) { return td.textContent; }));
        });
        exportToCsv('BitcoinFireExport.csv', rows);
    });
});

// ---- Visit counter (once per browser session) --------------------------------
document.addEventListener('DOMContentLoaded', function () {
    if (sessionStorage.getItem('visited')) return;
    fetch('/increment-visit-count', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }).then(function (response) {
        if (response.ok) sessionStorage.setItem('visited', 'true');
    }).catch(function (error) {
        console.error('Error:', error);
    });
});

// ---- Input formatting (currency / percentage) --------------------------------
$(document).ready(function () {
    function formatCurrency(value) {
        var num = parseFloat(value.replace(/[^0-9.]/g, ''));
        if (isNaN(num)) return value;
        return "$" + Math.round(num).toLocaleString('en-US');
    }
    function unformatCurrency(value) { return value.replace(/[\$,]/g, ''); }
    function formatPercentage(value) {
        var num = parseFloat(value.replace(/[^0-9.]/g, ''));
        if (isNaN(num)) return value;
        return Math.round(num) + "%";
    }
    function unformatPercentage(value) { return value.replace(/[%]/g, ''); }

    var percentFields = [
        '#custom_model_fixed', '#max_custom_model_range', '#min_custom_model_range',
        '#withdrawal_percentage', '#max_withdrawal', '#min_withdrawal', '#taxes', '#inflation'
    ];
    var currencyField = '#withdrawal_usd';

    // Format any pre-filled values on load
    percentFields.forEach(function (selector) {
        var value = $(selector).val();
        if (value && value.trim() !== "") $(selector).val(formatPercentage(value));
    });
    var currencyValue = $(currencyField).val();
    if (currencyValue && currencyValue.trim() !== "") $(currencyField).val(formatCurrency(currencyValue));

    // Strip formatting on focus, re-apply on blur
    percentFields.forEach(function (selector) {
        $(selector).on('focus', function () {
            if ($(this).val().trim() !== "") $(this).val(unformatPercentage($(this).val()));
        }).on('blur', function () {
            if ($(this).val().trim() !== "") $(this).val(formatPercentage($(this).val()));
        });
    });
    $(currencyField).on('focus', function () {
        if ($(this).val().trim() !== "") $(this).val(unformatCurrency($(this).val()));
    }).on('blur', function () {
        if ($(this).val().trim() !== "") $(this).val(formatCurrency($(this).val()));
    });

    // Strip all formatting before submit so the server receives raw numbers
    $("form").on("submit", function () {
        percentFields.forEach(function (selector) {
            $(selector).val($(selector).val().replace(/[%]/g, ''));
        });
        $(currencyField).val($(currencyField).val().replace(/[\$,]/g, ''));
    });
});
