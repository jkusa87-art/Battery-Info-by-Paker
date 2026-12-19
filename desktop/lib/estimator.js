'use strict';
// Szacowanie czasów jak w BatteryInfoView: z zmiany pojemności w ostatnich ~30 s.
// Gdy próbek jest jeszcze za mało, używamy chwilowej mocy.

const WINDOW_MS = 120000;   // trzymamy próbki z ostatnich 2 minut
const MIN_SPAN_MS = 30000;  // minimalny odstęp próbek do liczenia z pojemności

function createEstimator() {
  let samples = [];

  // Zwraca prędkość zmiany pojemności w mWh/min (dodatnia = ładowanie) albo null
  function rate(now) {
    const old = samples.find((s) => now - s.t >= MIN_SPAN_MS) ? samples.filter((s) => now - s.t >= MIN_SPAN_MS).pop() : null;
    const cur = samples[samples.length - 1];
    if (!old || !cur || cur.t === old.t) return null;
    return ((cur.mwh - old.mwh) / (cur.t - old.t)) * 60000;
  }

  function apply(m, now) {
    now = now == null ? Date.now() : now;
    m.remainingTimeMin = m.fullTimeMin = m.chargeRemainingMin = m.chargeTotalMin = null;
    m.estimateSource = null;
    if (!m.present) { samples = []; return m; }

    const last = samples[samples.length - 1];
    if (last && (last.state !== m.state || last.id !== m.batteryId || now <= last.t || now - last.t > WINDOW_MS)) samples = []; // zmiana stanu zeruje pomiar
    if (m.remainingMwh == null || m.capacityEstimated || m.batteryId === null) samples = [];
    if (m.remainingMwh != null && !m.capacityEstimated && m.batteryId !== null) {
      samples.push({ t: now, mwh: m.remainingMwh, state: m.state, id: m.batteryId });
      samples = samples.filter((s) => now - s.t <= WINDOW_MS);
    }

    let perMin = rate(now);                              // mWh/min ze zmiany pojemności
    if (perMin == null || perMin === 0 || (m.state === 'charging' && perMin < 0) || (m.state === 'discharging' && perMin > 0)) {
      perMin = m.powerW != null && m.powerW !== 0 ? (m.powerW * 1000) / 60 : null; // z chwilowej mocy
    }
    else m.estimateSource = 'capacity';
    if (perMin == null || perMin === 0) return m;
    if (!m.estimateSource) m.estimateSource = 'power';

    if (m.state === 'discharging' && perMin < 0) {
      const use = -perMin;
      if (m.remainingMwh != null) m.remainingTimeMin = m.remainingMwh / use;
      if (m.fullMwh != null) m.fullTimeMin = m.fullMwh / use;
    } else if (m.state === 'charging' && perMin > 0) {
      if (m.fullMwh != null && m.remainingMwh != null) m.chargeRemainingMin = Math.max(0, (m.fullMwh - m.remainingMwh) / perMin);
      if (m.fullMwh != null) m.chargeTotalMin = m.fullMwh / perMin;
    }
    for (const k of ['remainingTimeMin', 'fullTimeMin', 'chargeRemainingMin', 'chargeTotalMin']) {
      if (m[k] != null && (!isFinite(m[k]) || m[k] < 0 || m[k] > 60 * 99)) m[k] = null;
    }
    return m;
  }

  return { apply, reset: () => { samples = []; } };
}

module.exports = { createEstimator };
