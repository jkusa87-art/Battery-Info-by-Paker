'use strict';
// Objawy niesprawnej baterii widoczne tylko w czasie: długo podłączona, a nie ładuje się, albo nagły spadek poziomu.
// Zapamiętane na 30 dni, bo taka bateria potrafi potem znowu pokazywać 100%.
const DAY = 86400000, GAP = 60000, STUCK = 30 * 60000;

function createFaults(saved) {
  let s = saved && typeof saved === 'object' ? { key: String(saved.key || ''), stuck: +saved.stuck || 0, drop: +saved.drop || 0 } : { key: '', stuck: 0, drop: 0 };
  let recent = [], since = 0, low = null, lastAt = 0;

  // zwraca true, gdy jest co zapisać
  function update(m) {
    if (!m.present || m.level == null) return false;
    const now = m.time, key = [m.name, m.serial, m.designMwh].join('|');
    let changed = false;
    if (key !== s.key) { changed = s.stuck > 0 || s.drop > 0; s = { key, stuck: 0, drop: 0 }; recent = []; since = 0; }   // wymieniona bateria
    if (now - lastAt > GAP || now < lastAt) { recent = []; since = 0; }   // uśpienie albo przerwa w pomiarach niczego nie dowodzi
    lastAt = now;
    recent = recent.filter((x) => now - x.at <= GAP);
    if (m.state !== 'discharging') recent = [];
    else {
      if (recent.length && recent[0].level - m.level >= 10) { changed = !s.drop || now - s.drop > DAY || changed; s.drop = now; recent = []; }
      recent.push({ at: now, level: m.level });
    }
    if (m.acOnline === true && m.level <= 5 && (low == null || !since || m.level <= low)) {
      if (!since) { since = now; low = m.level; }
      if (now - since >= STUCK) { changed = !s.stuck || now - s.stuck > DAY || changed; s.stuck = now; }
    } else since = 0;
    return changed;
  }
  const active = (now = Date.now()) => ({ stuck: now - s.stuck < 30 * DAY ? s.stuck : 0, drop: now - s.drop < 30 * DAY ? s.drop : 0 });
  return { update, active, data: () => ({ ...s }) };
}
module.exports = { createFaults };
