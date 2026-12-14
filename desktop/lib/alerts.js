'use strict';
// Alarmy poziomu baterii: górny przy ładowaniu (np. 80%) i dolny przy rozładowaniu (np. 20%).
// Każdy alarm odzywa się raz na cykl, dopóki warunek się nie cofnie.

const { translator } = require('./i18n');

function createAlerts(tr) {
  let t = tr || translator('en');
  let highFired = false, lowFired = false;

  function check(m, cfg) {
    const out = [];
    if (!cfg || !cfg.enabled || !m.present || m.level == null) { highFired = lowFired = false; return out; }

    if (m.state === 'charging' || m.state === 'full' || m.state === 'ac') {
      if (m.level >= cfg.highPct && !highFired) {
        highFired = true;
        out.push({ id: 'high', title: t('hiT', m.level), body: t('hiB', cfg.highPct) });
      }
      if (m.level < cfg.highPct - 2) highFired = false;
      lowFired = false;
    } else if (m.state === 'discharging') {
      if (m.level <= cfg.lowPct && !lowFired) {
        lowFired = true;
        out.push({ id: 'low', title: t('loT', m.level), body: t('loB', cfg.lowPct) });
      }
      if (m.level > cfg.lowPct + 3) lowFired = false;
      highFired = false;
    }
    return out;
  }
  return { check, setTranslator: (x) => { t = x; } };
}

module.exports = { createAlerts };
