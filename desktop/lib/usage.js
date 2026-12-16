'use strict';
// Zużycie energii komputera bez baterii: od włączenia, dzisiaj, 7 i 30 dni, od początku pomiaru.
// Liczy się tylko czas, w którym program działa.
const HOUR = 3600000;
const MAX_GAP = 30000;      // dłuższa przerwa (uśpienie, zamknięty program) nie jest doliczana
const KEEP_HOURS = 24 * 45; // starsze godziny trafiają do jednej sumy „old”

const monthStart = (now, back) => {
  const n = new Date(now);
  return new Date(n.getFullYear(), n.getMonth() - back, 1).getTime();
};

function createUsage(saved) {
  const d = saved && saved.hours ? saved : { since: null, last: null, hours: {}, old: [0, 0], boot: { at: 0, wh: 0, sec: 0 } };

  function add(watts, now, bootAt) {
    // czas włączenia bywa liczony z dokładnością do sekund – mała różnica to ten sam start
    if (bootAt && Math.abs(bootAt - d.boot.at) > 120000) d.boot = { at: bootAt, wh: 0, sec: 0 };
    const dt = d.last == null ? 0 : now - d.last;
    d.last = now;
    if (d.since == null) d.since = now;
    if (!(dt > 0 && dt <= MAX_GAP) || !(watts >= 0)) return;
    const wh = (watts * dt) / HOUR, sec = dt / 1000;
    const key = Math.floor(now / HOUR) * HOUR;
    const h = d.hours[key] || (d.hours[key] = [0, 0]);
    h[0] += wh; h[1] += sec;
    d.boot.wh += wh; d.boot.sec += sec;
    const mk = monthStart(now, 0);
    const mm = d.months || (d.months = {});
    const mo = mm[mk] || (mm[mk] = [0, 0]);
    mo[0] += wh; mo[1] += sec;
    for (const k of Object.keys(d.hours)) {
      if (now - k > KEEP_HOURS * HOUR) { d.old[0] += d.hours[k][0]; d.old[1] += d.hours[k][1]; delete d.hours[k]; }
    }
  }

  // od północy sprzed (days - 1) dni, czasu lokalnego
  function sumDays(days, now) {
    const t = new Date(now);
    const from = new Date(t.getFullYear(), t.getMonth(), t.getDate() - (days - 1)).getTime();
    let wh = 0, sec = 0;
    for (const [k, v] of Object.entries(d.hours)) if (+k >= from) { wh += v[0]; sec += v[1]; }
    return { wh, sec };
  }

  // słupki: 24 godziny, 30 dni, 12 miesięcy – [{ t: początek okresu, wh }], od najstarszego
  function series(now) {
    const hourNow = Math.floor(now / HOUR) * HOUR;
    const hours = Array.from({ length: 24 }, (_, i) => {
      const t = hourNow - (23 - i) * HOUR;
      return { t, wh: (d.hours[t] || [0])[0] };
    });
    const n = new Date(now);
    const dayStart = (back) => new Date(n.getFullYear(), n.getMonth(), n.getDate() - back).getTime();
    const days = Array.from({ length: 30 }, (_, i) => ({ t: dayStart(29 - i), wh: 0 }));
    for (const [k, v] of Object.entries(d.hours)) {
      for (let i = days.length - 1; i >= 0; i--) {
        if (+k >= days[i].t) { if (+k < dayStart(28 - i)) days[i].wh += v[0]; break; }
      }
    }
    const months = Array.from({ length: 12 }, (_, i) => {
      const t = monthStart(now, 11 - i);
      return { t, wh: ((d.months || {})[t] || [0])[0] };
    });
    return { hours, days, months };
  }

  function summary(now) {
    let wh = d.old[0], sec = d.old[1];
    for (const v of Object.values(d.hours)) { wh += v[0]; sec += v[1]; }
    return {
      since: d.since,
      boot: { wh: d.boot.wh, sec: d.boot.sec },
      today: sumDays(1, now), d7: sumDays(7, now), d30: sumDays(30, now),
      all: { wh, sec },
      series: series(now)
    };
  }

  return { add, summary, data: () => d };
}

module.exports = { createUsage };
