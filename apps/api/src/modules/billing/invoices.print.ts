// Renders the printable bill in the farmer's language (PS-23). Every database value is escaped.

import type { InvoiceRecord } from './invoices.queries.ts';

const LABELS = {
  hi: {
    title: 'किराया बिल',
    invoice: 'बिल संख्या',
    date: 'जारी करने की तारीख',
    due: 'भुगतान की अंतिम तारीख',
    farmer: 'किसान',
    item: 'विवरण',
    quantity: 'मात्रा',
    rate: 'दर',
    amount: 'राशि',
    total: 'कुल',
    // PS-25: machine hire is free of GST.
    tax: 'कृषि मशीन किराये पर कोई GST नहीं लिया गया है',
    units: { hour: 'घंटा', acre: 'एकड़', day: 'दिन', item: 'नग' },
  },
  en: {
    title: 'Rental bill',
    invoice: 'Invoice number',
    date: 'Issued on',
    due: 'Due on',
    farmer: 'Farmer',
    item: 'Description',
    quantity: 'Quantity',
    rate: 'Rate',
    amount: 'Amount',
    total: 'Total',
    tax: 'No GST is charged on agricultural machinery hire',
    units: { hour: 'hour', acre: 'acre', day: 'day', item: 'item' },
  },
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const STYLES = `
body{font-family:'Noto Sans Devanagari','Nirmala UI',Arial,sans-serif;color:#17211b;margin:2rem}
h1{margin-bottom:.25rem}
table{border-collapse:collapse;width:100%;margin-top:2rem}
th,td{border-bottom:1px solid #bbb;padding:.65rem;text-align:left}
.number{text-align:right;font-variant-numeric:tabular-nums}
.total{text-align:right;font-size:1.2rem;margin-top:1.5rem}
@media print{body{margin:0}}`;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]!);
}

/** Formats "120000.50" as "₹1,20,000.50" without turning money into a float. */
function formatRupees(amount: string): string {
  const [whole = '0', paise = ''] = amount.split('.');
  return `₹${BigInt(whole).toLocaleString('en-IN')}.${paise.padEnd(2, '0')}`;
}

/** Formats a calendar date ("2026-06-20") as "20 Jun 2026". UTC keeps the day from moving. */
function formatDate(date: string, language: 'hi' | 'en'): string {
  return new Intl.DateTimeFormat(`${language}-IN`, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export function renderInvoice(invoice: InvoiceRecord): string {
  const language = invoice.farmerLanguage === 'en' ? 'en' : 'hi';
  const labels = LABELS[language];
  const lines = invoice.lines
    .map(
      (line) => `<tr>
<td>${escapeHtml(line.description)}</td>
<td class="number">${escapeHtml(line.quantity)} ${labels.units[line.unit]}</td>
<td class="number">${formatRupees(line.rate)}</td>
<td class="number">${formatRupees(line.amount)}</td>
</tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${labels.title} ${escapeHtml(invoice.invoiceNo)}</title>
<style>${STYLES}</style>
</head>
<body>
<h1>${labels.title}</h1>
<p>${labels.invoice}: ${escapeHtml(invoice.invoiceNo)}</p>
<p>${labels.date}: ${formatDate(invoice.issuedOn, language)} · ${labels.due}: ${formatDate(invoice.dueOn, language)}</p>
<p>${labels.farmer}: ${escapeHtml(invoice.farmerName)} · ${escapeHtml(invoice.farmerPhone)}</p>
<table>
<thead><tr><th>${labels.item}</th><th class="number">${labels.quantity}</th><th class="number">${labels.rate}</th><th class="number">${labels.amount}</th></tr></thead>
<tbody>${lines}</tbody>
</table>
<p class="total">${labels.total}: ${formatRupees(invoice.total)}</p>
<p>${labels.tax}</p>
<script>window.print()</script>
</body>
</html>`;
}
