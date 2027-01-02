'use strict';
// Raport o baterii do pliku: TXT, HTML (do druku) albo CSV.
const rowsLib = require('../renderer/rows');
const { translator, RTL } = require('./i18n');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safeCell = s => /^[\s]*[=+@-]/.test(String(s)) ? "'" + s : s;
const csv = (s) => `"${String(safeCell(s)).replace(/"/g, '""')}"`;

function build(format, batteries, lang, when = new Date()) {
  const t = translator(lang);
  const R = rowsLib.create(t, lang);
  const date = when.toLocaleString(R.locale);
  const blocks = batteries.map((d, i) => {
    const list = R.rows(d).map(([, label, v]) => [label, v || t('nodata')]);
    if (d.currentMa != null) list.splice(1, 0, [t('current'), `${R.nf(d.currentMa)} mA`]);
    R.condition(d).lines.forEach((x) => list.push([t('cond'), x]));
    return { title: batteries.length > 1 ? `${t('battery')} ${i + 1}` : null, list };
  });
  if (format === 'csv') {
    return '﻿' + blocks.map((b) => b.list.map(([k, v]) => `${csv(k)},${csv(v)}`).join('\r\n')).join('\r\n\r\n') + '\r\n';
  }
  if (format === 'html') {
    const tables = blocks.map((b) => `${b.title ? `<h2>${esc(b.title)}</h2>` : ''}<table>${b.list.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`).join('');
    return `<!DOCTYPE html>
<html lang="${lang}" dir="${RTL.includes(lang) ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(t('report'))}</title>
<style>body{font:14px "Segoe UI",sans-serif;margin:32px;color:#101828}h1{font-size:20px;margin:0 0 4px}table{border-collapse:collapse;margin-top:14px;min-width:460px}th,td{border-bottom:1px solid #e1e6ee;padding:4px 12px;text-align:start}th{font-weight:500;color:#4b5870}</style></head>
<body><h1>${esc(t('report'))}</h1><div>Battery &amp; Power Info by Paker · ${esc(date)}</div>${tables}</body></html>
`;
  }
  return ['Battery & Power Info by Paker', `${t('report')} – ${date}`, '']
    .concat(blocks.flatMap((b) => [...(b.title ? [b.title] : []), ...b.list.map(([k, v]) => `${k}: ${v}`), '']))
    .join('\r\n');
}

const formatOf = (file) => (/\.html?$/i.test(file) ? 'html' : /\.csv$/i.test(file) ? 'csv' : 'txt');

// Wiersz poleceń jak w BatteryInfoView: /stext plik, /shtml plik, /scomma plik
function parseArgs(argv) {
  const map = { '/stext': 'txt', '/shtml': 'html', '/scomma': 'csv' };
  for (let i = 0; i < argv.length - 1; i++) {
    const f = map[String(argv[i]).toLowerCase()];
    if (f) return { format: f, file: argv[i + 1] };
  }
  return null;
}

module.exports = { build, formatOf, parseArgs };
