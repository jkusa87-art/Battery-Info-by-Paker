'use strict';
// Dziennik baterii zapisywany do pliku CSV (jak "Battery Log" w BatteryInfoView).
const fs = require('fs');
const path = require('path');

const HEADER = 'czas,status,poziom_proc,prad_mA,moc_W,napiecie_V,pozostala_mWh,pelna_mWh,zdrowie_proc\n';
const n = (v, d) => (v == null || !isFinite(v) ? '' : Number(v).toFixed(d));

function toCsvLine(m, when) {
  const d = when instanceof Date ? when : new Date(when == null ? Date.now() : when);
  return [
    d.toISOString(), m.state, n(m.level, 0), n(m.currentMa, 0), n(m.powerW, 2),
    n(m.voltageV, 3), n(m.remainingMwh, 0), n(m.fullMwh, 0), n(m.healthPct, 1)
  ].join(',') + '\n';
}

function append(file, m, when) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fresh = !fs.existsSync(file) || fs.statSync(file).size === 0;
  fs.appendFileSync(file, (fresh ? HEADER : '') + toCsvLine(m, when), 'utf8');
}

module.exports = { toCsvLine, append, HEADER };
