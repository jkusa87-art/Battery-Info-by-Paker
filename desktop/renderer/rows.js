'use strict';
// Lista parametrów – ta sama w oknie, w raporcie i w wierszu poleceń.
(function (root) {
  function create(t, lang) {
    const locale = lang === 'ca' ? 'ca-ES' : `${lang}-u-nu-latn`;
    const nf = (v, d = 0) =>
      v == null || !isFinite(v) ? null : v.toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
    const unit = (v, u, d = 0) => { const s = nf(v, d); return s == null ? null : `${s} ${u}`; };
    // mAh przeliczone z mWh przez bieżące napięcie (wartość przybliżona)
    const cap = (mwh, volt) => {
      const a = unit(mwh, 'mWh');
      return a && volt ? `${a} · ≈${nf(mwh / volt)} mAh` : a;
    };
    const minutes = (m) => {
      if (m == null) return null;
      const h = Math.floor(m / 60), r = Math.round(m % 60);
      return h ? `${h} h ${r} min` : `${r} min`;
    };
    const stateKey = { charging: 'charging', discharging: 'discharging', full: 'charged', ac: 'notcharging', unknown: 'unknown' };
    const stateText = (d) => t(stateKey[d.state] || 'unknown');

    // małe zużycie w Wh, od 1000 Wh w kWh
    const energy = (wh) => (wh < 1000 ? `${nf(wh, 1)} Wh` : `${nf(wh / 1000, 2)} kWh`);

    // zużycie i koszt: [klucz, okres, kWh, koszt, zmierzony czas]
    function usageRows(u) {
      if (!u) return [];
      return [['boot', 'uboot'], ['today', 'utoday'], ['d7', 'u7'], ['d30', 'u30'], ['all', 'uall']].map(([k, label]) => {
        const kwh = u[k].wh / 1000;
        return [k, t(label), energy(u[k].wh), `${nf(kwh * u.price, 2)} ${u.currency}`, minutes(u[k].sec / 60)];
      });
    }

    // Gdzie płynie moc (W): ac = z zasilacza, bat = przez baterię, dev = pobór komputera, rest = reszta poza CPU i GPU.
    // est = wyliczone, a nie zmierzone.
    function flows(d) {
      const v = (w, est) => (w == null || !isFinite(w) ? null : { w, est });
      if (d.pc) return { ac: v(d.pc.totalW, true), bat: null, dev: v(d.pc.totalW, true), rest: null };
      const c = d.chips;
      const chipsW = c && c.cpuW != null ? c.cpuW + (c.gpuW || 0) : null;
      const batW = d.powerW == null ? null : Math.abs(d.powerW);
      if (d.acOnline === false) {
        const known = chipsW != null && !c.estimated && batW != null && batW >= chipsW;
        return { ac: null, bat: v(batW, false), dev: v(batW, false), rest: known ? v(batW - chipsW, true) : null };
      }
      const dev = chipsW == null ? null : chipsW + (c.restW || 0);
      const toBat = d.state === 'charging' ? batW || 0 : d.state === 'discharging' ? -(batW || 0) : 0;
      return { ac: dev == null ? null : v(Math.max(0, dev + toBat), true), bat: v(batW, false), dev: v(dev, true),
        rest: chipsW == null ? null : v(c.restW || 0, true) };
    }
    const watts = (x) => (x == null ? null : `${x.est ? '≈' : ''}${nf(x.w, x.w < 1 ? 2 : 1)} W`);

    // Ocena baterii: poniżej 80% pojemności zużyta, poniżej 50% do wymiany; faults = objawy z ostatnich 30 dni (lib/faults.js)
    function condition(d) {
      const h = d.present ? d.healthPct : null, lines = [];
      const level = h == null || !isFinite(h) || h >= 79.95 ? null : h < 50 ? 'bad' : 'worn';
      if (level) lines.push(t(level === 'bad' ? 'cReplaceT' : 'cWornT', nf(h)));
      for (const [k, text] of [['stuck', 'cStuckT'], ['drop', 'cDropT']]) {
        const at = d.present && d.faults && d.faults[k];
        if (at) lines.push(t(text, new Date(at).toLocaleDateString(locale)));
      }
      return { level: level || (lines.length ? 'worn' : null), short: level ? t(level === 'bad' ? 'cReplace' : 'cWorn') : null, lines };
    }

    // [klucz, etykieta, wartość]
    const estimateMinutes = v => v == null ? null : '≈' + minutes(v);
    const capacity = (d, value) => value == null ? null : (d.capacityEstimated ? '≈' : '') + cap(value, d.voltageV);
    function rows(d) {
      if (d.pc) {
        const p = d.pc;
        const approx = (v, on) => { const s = unit(v, 'W', 1); return s && on ? `≈${s} (${t('estimate')})` : s; };
        return [
          ['pcpower', t('pcpower'), approx(p.totalW, p.estimated)],
          ['cpu', t('cpu'), approx(p.cpuW, p.estimated)],
          ['gpu', t('gpu'), unit(p.gpuW, 'W', 1)],
          ['cpuload', t('cpuload'), unit(p.loadPct, '%')],
          ['pcmaker', t('pcmaker'), d.systemManufacturer],
          ['pcmodel', t('pcmodel'), d.systemModel],
          ['system', t('system'), d.os],
          ...usageRows(d.usage).map(([k, label, kwh, cost, time]) => [`u_${k}`, label, `${kwh} · ${cost} · ${time}`])
        ];
      }
      // laptop: skąd dokąd płynie moc
      const c = d.chips;
      const f = flows(d);
      const parts = !c || (d.acOnline === false && !f.rest) ? [] : [
        ['cpu', t('cpu'), c.cpuW == null ? null : `${c.estimated ? '≈' : ''}${unit(c.cpuW, 'W', 1)}`],
        ...(c.gpuW == null ? [] : [['gpu', t('gpu'), unit(c.gpuW, 'W', 1)]]),
        ...(f.rest ? [['rest', t('rest'), watts(f.rest)]] : [])
      ];
      const chips = c ? [['pcpower', t('pcpower'), watts(f.dev)], ...parts] : [];
      return [
        ['status', t('status'), stateText(d)],
        ['charger', t('charger'), d.acOnline == null ? null : t(d.acOnline ? 'connected' : 'disconnected')],
        ['level', t('level'), unit(d.level, '%')],
        ['power', t('power'), d.powerW == null ? null : `${d.powerW > 0 ? '+' : ''}${nf(d.powerW, 2)} W`],
        ...chips,
        ['voltage', t('voltage'), unit(d.voltageV, 'V', 3)],
        ['energy', t('energy'), capacity(d, d.remainingMwh)],
        ['full', t('full'), capacity(d, d.fullMwh)],
        ['design', t('design'), capacity(d, d.designMwh)],
        ['health', t('health'), d.healthPct == null ? null : [unit(d.healthPct, '%', 1), condition(d).short].filter(Boolean).join(' · ')],
        ['wear', t('wear'), unit(d.wearPct, '%', 1)],
        ['tleft', t('tleft'), estimateMinutes(d.remainingTimeMin != null ? d.remainingTimeMin : d.runtimeMin)],
        ['tfull', t('tfull'), estimateMinutes(d.fullTimeMin)],
        ['tcharge', t('tcharge'), estimateMinutes(d.chargeRemainingMin)],
        ['cycles', t('cycles'), d.cycles == null ? null : String(d.cycles)],
        ['tech', t('tech'), d.chemistry],
        ['tchargetot', t('tchargetot'), estimateMinutes(d.chargeTotalMin)],
        ['low1', `${t('lowlvl')} (1)`, unit(d.lowCapacity1Mwh, 'mWh')],
        ['low2', `${t('lowlvl')} (2)`, unit(d.lowCapacity2Mwh, 'mWh')],
        ['bias', 'Critical Bias', d.criticalBias == null ? null : String(d.criticalBias)],
        ['mdate', t('mdate'), d.manufactureDate],
        ['battery', t('battery'), d.name],
        ['maker', t('maker'), d.manufacturer],
        ['serial', t('serial'), d.serial],
        ['pcmaker', t('pcmaker'), d.systemManufacturer],
        ['pcmodel', t('pcmodel'), d.systemModel],
        ['system', t('system'), d.os]
      ];
    }
    return { rows, condition, flows, watts, usageRows, energy, nf, unit, minutes, stateText, locale };
  }
  const api = { create };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PakerRows = api;
})(typeof window === 'object' ? window : globalThis);
