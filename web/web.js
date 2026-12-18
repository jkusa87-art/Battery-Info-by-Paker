'use strict';
// Wersja online: ten sam interfejs co na komputerze (desktop/renderer), a zamiast programu
// dane z przeglądarki (Battery Status API – Chrome, Edge, Opera, Samsung Internet).
(function () {
  const SITE = 'https://jkusa87-art.github.io/';
  const RTL = ['ar', 'fa'];
  const KEY = 'paker-battery-settings';
  const DEFAULTS = {
    alerts: { enabled: false, highPct: 80, lowPct: 20 },
    log: { enabled: false, intervalSec: 30 },
    alwaysOnTop: false, lang: '', dark: false, autostart: false,
    cpuMaxW: 65, cpuMaxBatW: 28, restW: 0, price: 1.1, currency: 'zł'
  };
  document.documentElement.classList.add('web');

  let dict = null;
  const loadDict = () => dict || (dict = fetch('locales/i18n.json').then((r) => r.json()));

  function readSettings() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
  }
  function writeSettings(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* brak pamięci */ }
    return s;
  }

  function pickLang(all) {
    const s = readSettings().lang;
    if (s && all[s]) return s;
    for (const l of navigator.languages || [navigator.language || 'en']) {
      if (all[l]) return l;
      if (/^zh-(TW|HK|MO|Hant)/i.test(l) && all['zh-TW']) return 'zh-TW';
      const base = l.split('-')[0].toLowerCase();
      if (all[base]) return base;
    }
    return 'en';
  }

  let lang = 'en';
  async function i18n() {
    const all = await loadDict();
    lang = pickLang(all);
    note(all[lang]);
    return {
      lang, rtl: RTL.includes(lang), dict: all[lang],
      languages: Object.keys(all).map((code) => ({ code, name: all[code].name }))
    };
  }

  // krótka informacja pod schematem: co strona umie, a czego nie
  let noteKey = 'webnote';
  function note(d) {
    let el = document.getElementById('webnote');
    if (!el) {
      el = document.createElement('p');
      el.id = 'webnote';
      el.className = 'webnote';
      const flow = document.getElementById('flow');
      flow.parentNode.insertBefore(el, flow.nextSibling);
    }
    el.textContent = d[noteKey] || '';
  }

  const mins = (s) => (isFinite(s) && s > 0 ? Math.round(s / 60) : null);
  let bat = null;
  async function battery() {
    if (!navigator.getBattery) {
      noteKey = 'webnobat';
      const all = await loadDict();
      note(all[lang]);
      return { ok: true, data: [{ present: false }] };
    }
    bat = bat || await navigator.getBattery();
    const level = Math.round(bat.level * 100);
    const state = bat.charging ? (level >= 100 ? 'full' : 'charging') : 'discharging';
    return {
      ok: true,
      data: [{
        present: true, web: true, state, level,
        acOnline: bat.charging,
        remainingTimeMin: bat.charging ? null : mins(bat.dischargingTime),
        chargeRemainingMin: bat.charging ? mins(bat.chargingTime) : null,
        os: navigator.userAgentData ? navigator.userAgentData.platform : null
      }]
    };
  }

  // raport do pliku .txt z tego, co widać w tabeli
  function saveReport() {
    const lines = ['Battery & Power Info by Paker', new Date().toLocaleString(), ''];
    for (const row of document.querySelectorAll('#grid dl > div')) {
      lines.push(`${row.querySelector('dt').textContent}: ${row.querySelector('dd').textContent}`);
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
    a.download = `battery-report-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  }

  window.paker = {
    getBattery: battery,
    getI18n: i18n,
    saveReport: async () => saveReport(),
    openSite: async () => { window.open(SITE, '_blank', 'noopener'); },
    getSettings: async () => readSettings(),
    setSettings: async (s) => writeSettings({ ...readSettings(), ...s }),
    getSessions: async () => [],
    getHealth: async () => [],
    showLog: async () => null
  };
})();
