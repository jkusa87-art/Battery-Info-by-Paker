'use strict';
// Śledzenie sesji ładowania: pozwala porównać ładowarki i kable (średni i szczytowy prąd/moc).

function createSessionTracker() {
  let cur = null;

  function finish(now) {
    const s = cur; cur = null;
    const minutes = (now - s.start) / 60000;
    if (minutes < 1 || !s.nMa && !s.nW) return null; // zbyt krótkie, pomijamy
    return {
      start: new Date(s.start).toISOString(),
      minutes: Math.round(minutes * 10) / 10,
      startLevel: s.startLevel, endLevel: s.endLevel,
      avgMa: s.nMa ? Math.round(s.sumMa / s.nMa) : null, peakMa: s.nMa ? Math.round(s.peakMa) : null,
      avgW: s.nW ? Math.round((s.sumW / s.nW) * 10) / 10 : null, peakW: s.nW ? Math.round(s.peakW * 10) / 10 : null,
      addedMwh: s.startMwh != null && s.endMwh != null ? Math.round(s.endMwh - s.startMwh) : null
    };
  }

  // Zwraca zakończoną sesję (obiekt) albo null
  function update(m, now) {
    now = now == null ? Date.now() : now;
    const charging = m.present && m.state === 'charging';
    if (cur && (cur.id !== m.batteryId || now < cur.last || now - cur.last > 120000)) cur = null;
    if (!charging) return cur ? finish(now) : null;
    if (!cur) {
      cur = { start: now, startLevel: m.level, endLevel: m.level, startMwh: m.remainingMwh, endMwh: m.remainingMwh,
        sumMa: 0, sumW: 0, nMa: 0, nW: 0, peakMa: 0, peakW: 0, id: m.batteryId, last: now };
    }
    cur.last = now; cur.endLevel = m.level; cur.endMwh = m.remainingMwh;
    if (m.currentMa != null && m.currentMa > 0) {
      cur.sumMa += m.currentMa; cur.nMa++;
      cur.peakMa = Math.max(cur.peakMa, m.currentMa);
    }
    if (m.powerW != null && m.powerW > 0) {
      cur.sumW += m.powerW; cur.nW++; cur.peakW = Math.max(cur.peakW, m.powerW);
    }
    return null;
  }

  return { update, reset: () => { cur = null; }, active: () => !!cur };
}

module.exports = { createSessionTracker };
