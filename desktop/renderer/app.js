'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const POLL_MS = 3000;
  const MAX_POINTS = 120;

  const history = [];
  let min = null, max = null, last = null;

  const nf = (v, d = 0) =>
    v == null || !isFinite(v) ? null : v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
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
      ['Pozostały czas pracy (szac.)', fmtMinutes(d.remainingTimeMin != null ? d.remainingTimeMin : d.runtimeMin)],
      ['Czas pracy na pełnej baterii (szac.)', fmtMinutes(d.fullTimeMin)],
      ['Pozostały czas ładowania (szac.)', fmtMinutes(d.chargeRemainingMin)],
      ['Całkowity czas ładowania (szac.)', fmtMinutes(d.chargeTotalMin)],
      ['Niski poziom baterii (1)', withUnit(d.lowCapacity1Mwh, 'mWh')],
      ['Niski poziom baterii (2)', withUnit(d.lowCapacity2Mwh, 'mWh')],
      ['Critical Bias', d.criticalBias == null ? na : String(d.criticalBias)],
      ['Data produkcji baterii', d.manufactureDate],
      ['Bateria', d.name],
      ['Producent baterii', d.manufacturer],
      ['Numer seryjny', d.serial],
      ['Producent komputera', d.systemManufacturer],
      ['Model komputera', d.systemModel],
      ['System', d.os]
    ];
  }

  // Dwie kolumny jak w BatteryInfoView: po lewej to, co się zmienia, po prawej dane baterii
  const LEFT = ['Status', 'Zasilacz', 'Poziom', 'Moc', 'Napięcie', 'Pozostała energia', 'Maks. pojemność (obecna)',
    'Pojemność fabryczna', 'Stan zdrowia', 'Zużycie baterii', 'Pozostały czas pracy (szac.)',
    'Czas pracy na pełnej baterii (szac.)', 'Pozostały czas ładowania (szac.)'];

  function renderGrid(d) {
    const all = rows(d);
    const grid = $('grid');
    grid.textContent = '';
    for (const list of [all.filter(([k]) => LEFT.includes(k)), all.filter(([k]) => !LEFT.includes(k))]) {
      const col = document.createElement('dl');
      for (const [k, v] of list) {
        const row = document.createElement('div');
        const kk = document.createElement('dt');
        kk.textContent = k;
        const vv = document.createElement('dd');
        vv.textContent = v || '—';
        vv.title = v || 'brak danych';
        if (!v) vv.className = 'na';
        row.append(kk, vv);
        col.append(row);
      }
      grid.append(col);
    }
  }

  // Schemat przepływu: zasilacz -> laptop -> bateria (ładowanie) albo bateria -> laptop (praca na baterii)
  function renderFlow(d) {
    const charging = d.state === 'charging';
    const draining = d.state === 'discharging';
    const ac = d.acOnline === true;
    const mode = charging ? 'charging' : draining ? 'draining' : 'idle';
    $('flow').className = 'flow ' + mode;
    $('lAc').className = 'link' + (ac ? ' right' : '');
    $('lBat').className = 'link' + (charging ? ' right' : draining ? ' left' : '');
    $('nAc').className = 'node' + (ac ? '' : ' off');
    $('acText').textContent = ac ? 'Zasilacz' : 'Zasilacz odłączony';
    $('batText').textContent = d.level == null ? 'Bateria' : `Bateria ${d.level}%`;
    $('batFill').setAttribute('width', String(Math.round(Math.max(0, Math.min(100, d.level || 0)) * 0.36)));
    $('dir').textContent = !d.present ? '—'
      : charging ? 'Prąd płynie z ładowarki do laptopa i do baterii'
      : draining ? (ac ? 'Ładowarka nie wystarcza – bateria też zasila laptop' : 'Prąd płynie z baterii do laptopa')
      : ac ? 'Laptop pracuje z ładowarki, bateria nie pobiera prądu'
      : 'Kierunek przepływu nieznany';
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
    renderFlow(d);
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

  // ---- ustawienia, sesje, historia zdrowia ----
  let settings = null;
  const num2 = (v) => (v == null ? '' : v);

  function readForm() {
    return {
      alerts: { enabled: $('alEnabled').checked, highPct: +$('alHigh').value, lowPct: +$('alLow').value },
      log: { enabled: $('logEnabled').checked, intervalSec: +$('logInt').value },
      alwaysOnTop: $('onTop').checked
    };
  }
  function fillForm(s) {
    $('alEnabled').checked = s.alerts.enabled; $('alHigh').value = s.alerts.highPct; $('alLow').value = s.alerts.lowPct;
    $('logEnabled').checked = s.log.enabled; $('logInt').value = String(s.log.intervalSec);
    if (![...$('logInt').options].some((o) => o.value === String(s.log.intervalSec))) {
      const o = document.createElement('option'); o.value = String(s.log.intervalSec); o.textContent = s.log.intervalSec + ' s'; $('logInt').append(o);
      $('logInt').value = String(s.log.intervalSec);
    }
    $('onTop').checked = s.alwaysOnTop;
  }
  async function saveForm() { settings = await window.paker.setSettings(readForm()); fillForm(settings); }

  function renderSessions(list) {
    const box = $('sessions');
    box.textContent = '';
    if (!list.length) { box.textContent = 'Brak zapisanych sesji. Podłącz zasilacz i poczekaj minutę.'; box.className = 'tbl note'; return; }
    box.className = 'tbl';
    const t = document.createElement('table');
    const head = ['Start', 'Czas', 'Poziom', 'Śr. prąd', 'Szczyt prądu', 'Śr. moc', 'Szczyt mocy', 'Dodano'];
    const tr0 = document.createElement('tr');
    head.forEach((h) => { const th = document.createElement('th'); th.textContent = h; tr0.append(th); });
    t.append(tr0);
    for (const s of list) {
      const tr = document.createElement('tr');
      const cells = [
        new Date(s.start).toLocaleString('pl-PL'), fmtMinutes(s.minutes), `${num2(s.startLevel)}% → ${num2(s.endLevel)}%`,
        withUnit(s.avgMa, 'mA'), withUnit(s.peakMa, 'mA'), withUnit(s.avgW, 'W', 1), withUnit(s.peakW, 'W', 1), withUnit(s.addedMwh, 'mWh')
      ];
      cells.forEach((c) => { const td = document.createElement('td'); td.textContent = c == null ? '—' : c; tr.append(td); });
      t.append(tr);
    }
    box.append(t);
  }

  function renderHealth(list) {
    const c = $('healthGraph');
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    const note = $('healthNote');
    if (list.length < 2) {
      note.textContent = list.length ? 'Pierwszy pomiar zapisany. Wykres pojawi się po kolejnym dniu użycia.' : 'Brak danych o zdrowiu baterii.';
      return;
    }
    const vals = list.map((e) => e.healthPct);
    const lo = Math.max(0, Math.min(...vals) - 2), hi = Math.min(100, Math.max(...vals) + 2), span = hi - lo || 1;
    g.strokeStyle = '#00bfa5'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
    vals.forEach((v, i) => {
      const x = 6 + (i / (vals.length - 1)) * (w - 12), y = h - 8 - ((v - lo) / span) * (h - 16);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.stroke();
    note.textContent = `${list[0].date}: ${nf(vals[0], 1)}%  →  ${list[list.length - 1].date}: ${nf(vals[vals.length - 1], 1)}%`;
  }

  async function refreshHistory() {
    try {
      renderSessions(await window.paker.getSessions());
      renderHealth(await window.paker.getHealth());
    } catch { /* ignoruj */ }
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

  $('more').addEventListener('click', () => {
    const open = $('extra').hidden;
    $('extra').hidden = !open;
    $('home').hidden = open;
    $('more').textContent = open ? '← Wróć' : 'Wykresy i ustawienia';
    if (open) { drawGraph(); refreshHistory(); }
  });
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

  ['alEnabled', 'alHigh', 'alLow', 'logEnabled', 'logInt', 'onTop'].forEach((id) => $(id).addEventListener('change', saveForm));
  $('openLog').addEventListener('click', () => window.paker.showLog());
  window.addEventListener('resize', () => window.paker.getHealth().then(renderHealth));

  window.paker.getSettings().then((s) => { settings = s; fillForm(s); });
  refreshHistory();
  setInterval(refreshHistory, 30000);
  tick();
})();
