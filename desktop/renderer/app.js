'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const POLL_MS = 2000;
  const MAX_POINTS = 120;

  const history = [];
  let min = null, max = null, last = null;

  const nf = (v, d = 0) =>
    v == null || !isFinite(v) ? null : v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const withUnit = (v, unit, d = 0) => { const s = nf(v, d); return s == null ? null : `${s} ${unit}`; };

  function fmtMinutes(min) {
    if (min == null) return null;
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    return h ? `${h} h ${m} min` : `${m} min`;
  }

  function rows(d) {
    const na = null;
    return [
      ['Status', d.stateText],
      ['Zasilacz', d.acOnline == null ? na : d.acOnline ? 'Podłączony' : 'Niepodłączony'],
      ['Poziom', withUnit(d.level, '%')],
      ['Moc', d.powerW == null ? na : `${d.powerW > 0 ? '+' : ''}${nf(d.powerW, 2)} W`],
      ['Napięcie', withUnit(d.voltageV, 'V', 3)],
      ['Pozostała energia', withUnit(d.remainingMwh, 'mWh')],
      ['Maks. pojemność (obecna)', withUnit(d.fullMwh, 'mWh')],
      ['Pojemność fabryczna', withUnit(d.designMwh, 'mWh')],
      ['Stan zdrowia', withUnit(d.healthPct, '%', 1)],
      ['Zużycie baterii', withUnit(d.wearPct, '%', 1)],
      ['Liczba cykli', d.cycles == null ? na : String(d.cycles)],
      ['Technologia', d.chemistry],
      ['Czas pracy', fmtMinutes(d.runtimeMin)],
      ['Bateria', d.name],
      ['Producent baterii', d.manufacturer],
      ['Numer seryjny', d.serial],
      ['Producent komputera', d.systemManufacturer],
      ['Model komputera', d.systemModel],
      ['System', d.os]
    ];
  }

  function renderGrid(d) {
    const grid = $('grid');
    grid.textContent = '';
    for (const [k, v] of rows(d)) {
      const card = document.createElement('div');
      card.className = 'card';
      const kk = document.createElement('div');
      kk.className = 'k';
      kk.textContent = k;
      const vv = document.createElement('div');
      vv.className = 'v' + (v ? '' : ' na');
      vv.textContent = v || 'brak danych';
      card.append(kk, vv);
      grid.append(card);
    }
  }

  function drawGraph() {
    const c = $('graph');
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    if (history.length < 2) return;
    const lo = Math.min(0, ...history), hi = Math.max(0, ...history);
    const span = hi - lo || 1;
    const y = (v) => h - 8 - ((v - lo) / span) * (h - 16);
    g.strokeStyle = '#cfd8dc'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, y(0)); g.lineTo(w, y(0)); g.stroke();
    g.strokeStyle = '#00bfa5'; g.lineWidth = 2; g.lineJoin = 'round';
    g.beginPath();
    history.forEach((v, i) => {
      const x = (i / (MAX_POINTS - 1)) * w;
      i ? g.lineTo(x, y(v)) : g.moveTo(x, y(v));
    });
    g.stroke();
  }

  function render(d) {
    last = d;
    const msg = $('msg');
    if (!d.present) {
      msg.hidden = false;
      msg.textContent = d.source === 'unsupported' ? d.stateText : 'Nie wykryto baterii w tym urządzeniu (komputer stacjonarny?).';
    } else {
      msg.hidden = true;
    }
    $('state').textContent = d.stateText || '—';
    $('cur').textContent = d.currentMa == null ? '—' : `${d.currentMa > 0 ? '' : d.currentMa < 0 ? '−' : ''}${nf(Math.abs(d.currentMa))}`;
    $('pow').textContent = d.powerW == null ? '—' : nf(Math.abs(d.powerW), 2);
    if (d.currentMa != null) {
      min = min == null ? d.currentMa : Math.min(min, d.currentMa);
      max = max == null ? d.currentMa : Math.max(max, d.currentMa);
      history.push(d.currentMa);
      if (history.length > MAX_POINTS) history.shift();
    }
    $('min').textContent = min == null ? '—' : nf(min);
    $('max').textContent = max == null ? '—' : nf(max);
    renderGrid(d);
    drawGraph();
  }

  function report() {
    if (!last) return '';
    const lines = ['Battery Info by Paker', new Date().toLocaleString('pl-PL'), ''];
    for (const [k, v] of rows(last)) lines.push(`${k}: ${v || 'brak danych'}`);
    if (last.currentMa != null) lines.splice(3, 0, `Prąd: ${nf(last.currentMa)} mA`);
    return lines.join('\n');
  }

  async function tick() {
    try {
      const r = await window.paker.getBattery();
      if (r.ok) render(r.data);
      else { $('msg').hidden = false; $('msg').textContent = r.error; }
    } catch (e) {
      $('msg').hidden = false; $('msg').textContent = String(e.message || e);
    }
    setTimeout(tick, POLL_MS);
  }

  $('reset').addEventListener('click', () => { min = max = null; history.length = 0; if (last) render(last); });
  $('site').addEventListener('click', () => window.paker.openSite());
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(report()); $('copy').textContent = 'Skopiowano ✓'; }
    catch { $('copy').textContent = 'Nie udało się'; }
    setTimeout(() => ($('copy').textContent = 'Kopiuj raport'), 1500);
  });
  window.addEventListener('resize', drawGraph);

  // Logo: podczas ładowania animacja 4 klatek, inaczej klatka odpowiada poziomowi baterii
  let lf = 0;
  setInterval(() => {
    if (!last) return;
    const l = last.level || 0;
    lf = last.state === 'charging' ? (lf + 1) % 4 : l < 25 ? 0 : l < 50 ? 1 : l < 75 ? 2 : 3;
    $('logo').src = 'frames/f' + lf + '.png';
  }, 700);

  tick();
})();
