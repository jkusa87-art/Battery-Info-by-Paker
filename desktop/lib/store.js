'use strict';
// Proste pliki JSON w folderze danych aplikacji (ustawienia, sesje ładowania, historia zdrowia)
const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  alerts: { enabled: false, highPct: 80, lowPct: 20 },
  log: { enabled: false, intervalSec: 30 },
  alwaysOnTop: false,
  lang: '', // puste = język systemu
  dark: false,
  autostart: false,
  cpuMaxW: 65, // do szacunku poboru, gdy brak czujnika (komputer bez baterii)
  cpuMaxBatW: 28, // to samo na laptopie – mobilne procesory biorą mniej
  restW: 0,    // reszta zestawu doliczana do poboru (płyta, dyski, monitor)
  price: 1.1,  // cena 1 kWh
  currency: 'zł'
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, file);
}

const clampInt = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

// Scala wejście z interfejsu z domyślnymi i ogranicza wartości do rozsądnych zakresów
function sanitizeSettings(input) {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  const i = input || {};
  if (i.alerts) {
    s.alerts.enabled = !!i.alerts.enabled;
    s.alerts.highPct = clampInt(i.alerts.highPct, 50, 100, 80);
    s.alerts.lowPct = clampInt(i.alerts.lowPct, 3, 50, 20);
  }
  if (i.log) {
    s.log.enabled = !!i.log.enabled;
    s.log.intervalSec = clampInt(i.log.intervalSec, 5, 3600, 30);
  }
  s.alwaysOnTop = !!i.alwaysOnTop;
  s.lang = typeof i.lang === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/.test(i.lang) ? i.lang : '';
  s.dark = !!i.dark;
  s.autostart = !!i.autostart;
  s.cpuMaxW = i.cpuMaxW == null ? 65 : clampInt(i.cpuMaxW, 5, 500, 65);
  s.cpuMaxBatW = i.cpuMaxBatW == null ? 28 : clampInt(i.cpuMaxBatW, 5, 500, 28);
  s.restW = clampInt(i.restW == null ? 0 : i.restW, 0, 2000, 0);
  const price = Number(String(i.price == null ? 1.1 : i.price).replace(',', '.'));
  s.price = isFinite(price) && price >= 0 ? Math.min(price, 1000) : 1.1;
  s.currency = typeof i.currency === 'string' && i.currency.trim() ? i.currency.trim().slice(0, 6) : 'zł';
  return s;
}

function createStore(dir) {
  const f = (n) => path.join(dir, n);
  return {
    dir,
    logFile: f('battery-log.csv'),
    loadSettings: () => sanitizeSettings(readJson(f('settings.json'), {})),
    saveSettings: (s) => { const c = sanitizeSettings(s); writeJson(f('settings.json'), c); return c; },
    loadSessions: () => readJson(f('sessions.json'), []),
    saveSessions: (a) => writeJson(f('sessions.json'), a.slice(-100)),
    loadHealth: () => readJson(f('health.json'), []),
    saveHealth: (a) => writeJson(f('health.json'), a.slice(-730)),
    loadLaptop: () => readJson(f('laptop.json'), {}),
    saveLaptop: (v) => writeJson(f('laptop.json'), v),
    loadUsage: () => readJson(f('usage.json'), null),
    saveUsage: (u) => writeJson(f('usage.json'), u)
  };
}

// Jeden wpis zdrowia dziennie (data lokalna)
function recordHealth(list, m, now) {
  if (!m.present || m.healthPct == null) return false;
  const d = new Date(now == null ? Date.now() : now);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const last = list[list.length - 1];
  if (last && last.date === date) return false;
  list.push({ date, healthPct: Math.round(m.healthPct * 10) / 10, fullMwh: m.fullMwh, cycles: m.cycles });
  return true;
}

module.exports = { createStore, sanitizeSettings, recordHealth, DEFAULT_SETTINGS };
