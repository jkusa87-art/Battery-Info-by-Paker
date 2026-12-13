'use strict';
// Śledzenie sesji ładowania: pozwala porównać ładowarki i kable (średni i szczytowy prąd/moc).

function createSessionTracker() {
  let cur = null;

  function finish(now) {
    const s = cur; cur = null;
    const minutes = (now - s.start) / 60000;
    if (minutes < 1 || s.n === 0) return null; // zbyt krótkie, pomijamy
    return {
      start: new Date(s.start).toISOString(),
      minutes: Math.round(minutes * 10) / 10,
      startLevel: s.startLevel, endLevel: s.endLevel,
      avgMa: Math.round(s.sumMa / s.n), peakMa: Math.round(s.peakMa),
      avgW: Math.round((s.sumW / s.n) * 10) / 10, peakW: Math.round(s.peakW * 10) / 10,
      addedMwh: s.startMwh != null && s.endMwh != null ? Math.round(s.endMwh - s.startMwh) : null
    };
  }

  // Zwraca zakończoną sesję (obiekt) albo null
  function update(m, now) {
    now = now == null ? Date.now() : now;
    const charging = m.present && m.state === 'charging';
    if (!charging) return cur ? finish(now) : null;
    if (!cur) {
      cur = { start: now, startLevel: m.level, endLevel: m.level, startMwh: m.remainingMwh, endMwh: m.remainingMwh,
        sumMa: 0, sumW: 0, n: 0, peakMa: 0, peakW: 0 };
    }
    cur.endLevel = m.level; cur.endMwh = m.remainingMwh;
    if (m.currentMa != null && m.currentMa > 0) {
      cur.sumMa += m.currentMa; cur.sumW += m.powerW || 0; cur.n++;
      cur.peakMa = Math.max(cur.peakMa, m.currentMa);
      cur.peakW = Math.max(cur.peakW, m.powerW || 0);
    }
    return null;
  }

  return { update, active: () => !!cur };
}

module.exports = { createSessionTracker };
