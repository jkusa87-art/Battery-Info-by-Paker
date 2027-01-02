'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const POLL_MS = 3000;
  const MAX_POINTS = 120;

  const history = [];
  let min = null, max = null, last = null;

  let lang = 'en', dict = {}, R = null, batteries = [], selected = 0;
  const t = (k, ...a) => String(dict[k] || k).replace(/\{(\d)\}/g, (_, i) => a[+i]);
  const nf = (v, d) => R.nf(v, d);
  const withUnit = (v, u, d) => R.unit(v, u, d);
  const fmtMinutes = (m) => R.minutes(m);

  async function loadLanguage() {
    const i = await window.paker.getI18n();
    lang = i.lang; dict = i.dict; R = window.PakerRows.create(t, lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = i.rtl ? 'rtl' : 'ltr';
    for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
    const sel = $('lang');
    sel.textContent = '';
    for (const l of i.languages) {
      const o = document.createElement('option');
      o.value = l.code; o.textContent = l.name;
      sel.append(o);
    }
    sel.value = lang;
    if (!$('extra').hidden) $('more').textContent = `← ${t('back')}`;
  }

  // Dwie kolumny jak w BatteryInfoView: po lewej to, co się zmienia, po prawej dane baterii
  const LEFT = ['pcpower', 'cpu', 'gpu', 'cpuload', 'status', 'charger', 'level', 'power', 'voltage', 'energy', 'full', 'design', 'health', 'wear', 'tleft', 'tfull', 'tcharge'];

  function renderGrid(d) {
    const all = R.rows(d).filter(([k, , v]) => !k.startsWith('u_') // zużycie ma osobną tabelę
      // bez baterii: moc jest już u góry, pustych i zaślepkowych pól nie pokazujemy
      && !(d.chips && ['pcpower', 'cpu', 'gpu', 'rest'].includes(k)) // te są na schemacie
      && !(d.pc && (k === 'pcpower' || !v || /^(System Product Name|System manufacturer|To Be Filled)/i.test(v))));
    const cond = R.condition(d).level;
    const grid = $('grid');
    grid.textContent = '';
    for (const list of [all.filter(([k]) => LEFT.includes(k)), all.filter(([k]) => !LEFT.includes(k))]) {
      const col = document.createElement('dl');
      for (const [k, label, v] of list) {
        const row = document.createElement('div');
        const kk = document.createElement('dt');
        kk.textContent = label;
        const vv = document.createElement('dd');
        vv.textContent = v || '—';
        vv.title = v || t('nodata');
        if (!v) vv.className = 'na';
        else if (k === 'health' && cond) vv.className = cond;
        row.append(kk, vv);
        col.append(row);
      }
      grid.append(col);
    }
  }

  // delikatne ostrzeżenie o zużytej albo niesprawnej baterii
  function renderCondition(d) {
    const c = R.condition(d), box = $('cond');
    box.hidden = !c.lines.length;
    box.className = 'cond ' + (c.level || '');
    if ($('condText').textContent !== c.lines.join('')) $('condText').replaceChildren(...c.lines.map((x) => { const p = document.createElement('p'); p.textContent = x; return p; }));
    $('nBat').classList.toggle('bad', c.level === 'bad');
  }

  function renderUsage(d) {
    $('usage').hidden = !d.usage;
    for (const el of document.querySelectorAll('.pcset')) el.hidden = !d.pc;
    for (const el of document.querySelectorAll('.batonly')) el.hidden = !!d.pc; // tylko dla baterii
    const body = $('usageBody');
    body.textContent = '';
    for (const [, ...cells] of R.usageRows(d.usage)) {
      const tr = document.createElement('tr');
      for (const c of cells) { const td = document.createElement('td'); td.textContent = c; tr.append(td); }
      body.append(tr);
    }
    renderBars(d.usage);
  }

  // Wykres słupkowy zużycia; po najechaniu na słupek: okres, kWh i koszt
  let range = 'hours';
  function renderBars(u) {
    if (!u) return;
    const fmt = { hours: { hour: '2-digit', minute: '2-digit' }, days: { day: '2-digit', month: '2-digit' }, months: { month: '2-digit', year: 'numeric' } }[range];
    const label = (p) => new Date(p.t).toLocaleString(R.locale, fmt);
    const kwh = (wh) => `${R.energy(wh)} · ${nf((wh / 1000) * u.price, 2)} ${u.currency}`;
    const data = u.series[range];
    const top = Math.max(0, ...data.map((p) => p.wh));
    const box = $('bars');
    box.textContent = '';
    for (const p of data) {
      const col = document.createElement('div');
      col.title = `${label(p)}: ${kwh(p.wh)}`;
      const bar = document.createElement('i');
      bar.style.height = top ? `${(p.wh / top) * 100}%` : '0';
      col.append(bar);
      box.append(col);
    }
    $('chartMax').textContent = `${t('max')}: ${kwh(top)}`;
    $('ax0').textContent = label(data[0]);
    $('ax1').textContent = label(data[Math.floor(data.length / 2)]);
    $('ax2').textContent = label(data[data.length - 1]);
    for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('on', b.dataset.range === range);
  }

  // Baterie podłączonych urządzeń: ikona rodzaju, nazwa, pasek i poziom
  const ICONS = {
    mouse: 'M12 3a5 5 0 0 0-5 5v8a5 5 0 0 0 10 0V8a5 5 0 0 0-5-5zM12 7v3',
    keyboard: 'M3 7h18v10H3zM6 10h1M10 10h1M14 10h1M17 10h1M8 14h8',
    headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
    pad: 'M7 7h10a5 5 0 0 1 5 6l-1 4a2 2 0 0 1-4 0l-2-2H9l-2 2a2 2 0 0 1-4 0l-1-4a5 5 0 0 1 5-6zM7 10v3M5.500 11.500h3M16 11h.01M18 13h.01',
    other: 'M8 7l8 10-4 4V3l4 4-8 10'
  };
  async function renderDevices() {
    if (!window.paker.getDevices) return;
    const r = await window.paker.getDevices();
    for (const el of document.querySelectorAll('.devset')) el.hidden = false;
    $('devs').hidden = !r.ready;
    $('devNone').hidden = r.list.length > 0;
    $('devList').replaceChildren(...r.list.map((d) => {
      const p = d.percent != null ? d.percent : { low: 10, medium: 50, high: 80, full: 100 }[d.level];
      const row = document.createElement('div');
      row.className = 'devrow' + (p <= 20 ? ' low' : p <= 45 ? ' mid' : '');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', ICONS[d.kind] || ICONS.other); svg.append(path);
      const name = document.createElement('span'); name.className = 'devname'; name.textContent = d.name; name.title = d.name;
      const bar = document.createElement('span'); bar.className = 'devbar';
      const fill = document.createElement('i'); fill.style.width = p + '%'; bar.append(fill);
      const val = document.createElement('b'); val.textContent = (d.charging ? '⚡ ' : '') + d.text;
      row.append(svg, name, bar, val);
      return row;
    }));
  }

  // Zakładki przy dwóch bateriach
  function renderTabs() {
    const box = $('tabs');
    box.hidden = batteries.length < 2;
    box.textContent = '';
    batteries.forEach((_, i) => {
      const b = document.createElement('button');
      b.textContent = `${t('battery')} ${i + 1}`;
      if (i === selected) b.className = 'on';
      b.addEventListener('click', () => { selected = i; resetStats(); });
      box.append(b);
    });
  }

  // Schemat przepływu: zasilacz -> laptop -> bateria (ładowanie) albo bateria -> laptop (praca na baterii)
  function renderFlow(d) {
    const charging = d.state === 'charging';
    const draining = d.state === 'discharging';
    const ac = d.acOnline === true;
    const mode = charging ? 'charging' : draining ? 'draining' : 'idle';
    $('flow').className = 'flow ' + mode;
    const pc = !!d.pc;
    $('lBat').hidden = $('nBat').hidden = pc;
    $('pcText').textContent = t(pc ? 'computer' : 'laptop');
    // bez baterii to zwykle komputer stacjonarny – rysujemy monitor zamiast laptopa
    $('pcIcon').setAttribute('d', pc ? 'M10 6h44v28H10zM32 34v8M22 42h20' : 'M12 8h40v27H12zM4 40h56');
    if (pc) {
      $('flow').className = 'flow';
      $('lAc').className = 'link right';
      $('nAc').className = 'node';
      $('acText').textContent = t('charger');
      $('dir').textContent = t('pcnote');
      return;
    }
    $('lAc').className = 'link' + (ac ? ' right' : '');
    $('lBat').className = 'link' + (charging ? ' right' : draining ? ' left' : '');
    $('nAc').className = 'node' + (ac ? '' : ' off');
    $('acText').textContent = ac ? t('charger') : `${t('charger')}: ${t('disconnected')}`;
    $('batText').textContent = d.level == null ? t('battery') : `${t('battery')} \u2066${d.level}%\u2069`;
    $('batFill').setAttribute('width', String(Math.round(Math.max(0, Math.min(100, d.level || 0)) * 0.36)));
    $('dir').textContent = !d.present ? '—'
      : charging ? t('fCharge')
      : draining ? t(ac ? 'fWeak' : 'fBatt')
      : ac ? t('fAc') : t('fUnknown');
  }

  // waty przy każdym połączeniu i pod komputerem
  function renderWatts(d) {
    const f = R.flows(d);
    const set = (id, x) => { $(id).textContent = x && x.w > 0 ? R.watts(x) : ''; };
    set('wAc', f.ac);
    set('wBat', d.pc ? null : f.bat);
    set('wDev', f.dev);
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
    g.strokeStyle = dark() ? '#33405a' : '#cfd6e2'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, y(0)); g.lineTo(w, y(0)); g.stroke();
    g.strokeStyle = '#2fb36a'; g.lineWidth = 2; g.lineJoin = 'round';
    g.beginPath();
    history.forEach((v, i) => {
      const x = (i / (MAX_POINTS - 1)) * w;
      i ? g.lineTo(x, y(v)) : g.moveTo(x, y(v));
    });
    g.stroke();
  }

  function render() {
    const d = batteries[selected] || batteries[0];
    if (!d || !R) return;
    last = d;
    const msg = $('msg');
    const pc = d.pc;
    msg.hidden = d.present || !!pc;
    if (!d.present) msg.textContent = t('nobattery');
    $('state').textContent = pc ? t('pcpower') + (pc.estimated ? ` (${t('estimate')})` : '') : R.stateText(d);
    // wersja online nie zna prądu – na środku pokazuje poziom baterii
    const web = d.web && d.present;
    $('cur').textContent = pc ? `${pc.estimated ? '≈' : ''}${nf(pc.totalW, 1)}`
      : web ? nf(d.level)
      : d.currentMa == null ? '—' : `${d.currentMa < 0 ? '−' : ''}${nf(Math.abs(d.currentMa))}`;
    $('curUnit').textContent = pc ? 'W' : web ? '%' : 'mA';
    for (const el of document.querySelectorAll('.minmax .u')) el.textContent = pc ? 'W' : 'mA';
    $('powBox').hidden = !!pc;
    $('graphTitle').textContent = t(pc ? 'powergraph' : 'graph');
    $('pow').textContent = d.powerW == null ? '—' : nf(Math.abs(d.powerW), 2);
    $('min').textContent = min == null ? '—' : nf(min);
    $('max').textContent = max == null ? '—' : nf(max);
    renderTabs();
    renderFlow(d);
    renderWatts(d);
    const chips = d.chips ? R.rows(d).filter(([k]) => ['cpu', 'gpu', 'rest'].includes(k)).filter(([, , v]) => v) : [];
    $('chips').hidden = !chips.length;
    $('chips').textContent = chips.map(([, k, v]) => `${k}: ${v}`).join('  ·  ') + (chips.some(([, , v]) => v.startsWith('≈')) ? `  (≈ ${t('estimate')})` : '');
    renderCondition(d);
    renderGrid(d);
    renderUsage(d);
    drawGraph();
  }

  // nowy odczyt: dolicz do min/maks i wykresu, potem narysuj
  function sample() {
    const d = batteries[selected] || batteries[0];
    const v = !d ? null : d.pc ? d.pc.totalW : d.currentMa; // mA baterii albo W komputera
    if (v != null) {
      min = min == null ? v : Math.min(min, v);
      max = max == null ? v : Math.max(max, v);
      history.push(v);
      if (history.length > MAX_POINTS) history.shift();
    }
    render();
  }

  function resetStats() { min = max = null; history.length = 0; sample(); }

  function report() {
    if (!last) return '';
    const lines = ['Battery & Power Info by Paker', new Date().toLocaleString(R.locale), ''];
    for (const [, k, v] of R.rows(last)) lines.push(`${k}: ${v || t('nodata')}`);
    lines.push(...R.condition(last).lines);
    if (last.currentMa != null) lines.splice(3, 0, `${t('current')}: ${nf(last.currentMa)} mA`);
    return lines.join('\n');
  }

  // ---- ustawienia, sesje, historia zdrowia ----
  let settings = null;
  const num2 = (v) => (v == null ? '' : v);

  /* Wygląd wybiera wspólne menu pod kołem zębatym: automatyczny, jasny, ciemny. */
  const dark = () => document.documentElement.dataset.theme === 'dark';
  const paint = () => document.body.classList.toggle('dark', dark());
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); paint();
  /* Kto wcześniej włączył ciemny motyw, ma go dalej. */
  function keepDark(s) { try { if (s.dark && !localStorage.getItem('paker-theme') && window.PakerTheme) window.PakerTheme.set('dark'); } catch (e) { /* brak pamięci */ } }

  function readForm() {
    return {
      alerts: { enabled: $('alEnabled').checked, highPct: +$('alHigh').value, lowPct: +$('alLow').value },
      log: { enabled: $('logEnabled').checked, intervalSec: +$('logInt').value },
      alwaysOnTop: $('onTop').checked,
      autostart: $('autostart').checked,
      dark: dark(),
      cpuMaxW: +$('cpuMax').value,
      cpuMaxBatW: +$('cpuMaxBat').value,
      restW: +$('restW').value,
      price: $('price').value,
      currency: $('currency').value,
      devices: { tray: $('devTray').checked, low: $('devLow').checked },
      lang: settings ? settings.lang : ''
    };
  }
  function fillForm(s) {
    $('alEnabled').checked = s.alerts.enabled; $('alHigh').value = s.alerts.highPct; $('alLow').value = s.alerts.lowPct;
    $('logEnabled').checked = s.log.enabled; $('logInt').value = String(s.log.intervalSec);
    if (![...$('logInt').options].some((o) => o.value === String(s.log.intervalSec))) {
      const o = document.createElement('option'); o.value = String(s.log.intervalSec); o.textContent = s.log.intervalSec + ' s'; $('logInt').append(o);
      $('logInt').value = String(s.log.intervalSec);
    }
    if (s.devices) { $('devTray').checked = s.devices.tray; $('devLow').checked = s.devices.low; }
    $('onTop').checked = s.alwaysOnTop;
    $('autostart').checked = s.autostart;
    $('cpuMax').value = s.cpuMaxW;
    $('cpuMaxBat').value = s.cpuMaxBatW;
    $('restW').value = s.restW;
    $('price').value = s.price;
    $('currency').value = s.currency;
    $('autostartHome').checked = s.autostart;
  }
  async function saveForm() { settings = await window.paker.setSettings(readForm()); fillForm(settings); }

  function renderSessions(list) {
    const box = $('sessions');
    box.textContent = '';
    if (!list.length) { box.textContent = t('nosessions'); box.className = 'tbl note'; return; }
    box.className = 'tbl';
    const tbl = document.createElement('table');
    const head = ['start', 'duration', 'level', 'avgcur', 'peakcur', 'avgpow', 'peakpow', 'added'].map((k) => t(k));
    const tr0 = document.createElement('tr');
    head.forEach((h) => { const th = document.createElement('th'); th.textContent = h; tr0.append(th); });
    tbl.append(tr0);
    for (const s of list) {
      const tr = document.createElement('tr');
      const cells = [
        new Date(s.start).toLocaleString(R.locale), fmtMinutes(s.minutes), `${num2(s.startLevel)}% → ${num2(s.endLevel)}%`,
        withUnit(s.avgMa, 'mA'), withUnit(s.peakMa, 'mA'), withUnit(s.avgW, 'W', 1), withUnit(s.peakW, 'W', 1), withUnit(s.addedMwh, 'mWh')
      ];
      cells.forEach((c) => { const td = document.createElement('td'); td.textContent = c == null ? '—' : c; tr.append(td); });
      tbl.append(tr);
    }
    box.append(tbl);
  }

  function renderHealth(list) {
    const c = $('healthGraph');
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    const note = $('healthNote');
    if (list.length < 2) {
      note.textContent = t(list.length ? 'healthfirst' : 'nohealth');
      return;
    }
    const vals = list.map((e) => e.healthPct);
    const lo = Math.max(0, Math.min(...vals) - 2), hi = Math.min(100, Math.max(...vals) + 2), span = hi - lo || 1;
    g.strokeStyle = '#2fb36a'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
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

  /* pierwszy odczyt trwa czasem kilkanaście sekund: pokazujemy, że program pracuje, a nie wisi */
  let waitAt = 0;
  function waiting(on) {
    if (on && !waitAt) waitAt = Date.now(); if (!on) waitAt = 0;
    $('wait').hidden = !on; document.body.classList.toggle('reading', on);
    if (on) { $('waitText').textContent = t('wait'); $('waitLong').textContent = t('waitlong'); $('waitLong').hidden = Date.now() - waitAt < 5000; }
  }

  async function tick() {
    try {
      const r = await window.paker.getBattery();
      waiting(!!r.waiting);
      if (r.ok) {
        const previous = batteries[selected]?.batteryId;
        batteries = r.data;
        if (previous != null) {
          const index = batteries.findIndex(b => b.batteryId === previous);
          if (index >= 0) selected = index;
          else { selected = 0; resetStats(); }
        }
        if (selected >= batteries.length) { selected = 0; resetStats(); }
        sample();
      }
      else if (!r.waiting) { $('msg').hidden = false; $('msg').textContent = r.error; }
    } catch (e) {
      $('msg').hidden = false; $('msg').textContent = String(e.message || e);
    }
    try { await renderDevices(); } catch { /* sam odczyt baterii działa dalej */ }
    setTimeout(tick, POLL_MS);
  }

  $('more').addEventListener('click', () => {
    const open = $('extra').hidden;
    $('extra').hidden = !open;
    $('home').hidden = open;
    $('more').textContent = open ? `← ${t('back')}` : t('more');
    if (open) { drawGraph(); refreshHistory(); }
  });
  $('reset').addEventListener('click', resetStats);
  $('save').addEventListener('click', () => window.paker.saveReport());
  $('lang').addEventListener('change', async () => {
    settings = await window.paker.setSettings({ ...readForm(), lang: $('lang').value });
    await loadLanguage();
    render();
    refreshHistory();
  });
  $('site').addEventListener('click', () => window.paker.openSite());
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(report()); $('copy').textContent = `${t('copied')} ✓`; }
    catch { $('copy').textContent = '✕'; }
    setTimeout(() => ($('copy').textContent = t('copy')), 1500);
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

  ['cpuMax', 'cpuMaxBat', 'restW', 'price', 'currency', 'alEnabled', 'alHigh', 'alLow', 'logEnabled', 'logInt', 'onTop', 'autostart', 'devTray', 'devLow'].forEach((id) => $(id).addEventListener('change', saveForm));
  for (const b of document.querySelectorAll('.seg button')) b.addEventListener('click', () => { range = b.dataset.range; render(); });
  $('autostartHome').addEventListener('change', () => { $('autostart').checked = $('autostartHome').checked; saveForm(); });
  $('openLog').addEventListener('click', () => window.paker.showLog());
  window.addEventListener('resize', () => R && window.paker.getHealth().then(renderHealth));

  (async () => {
    await loadLanguage();
    settings = await window.paker.getSettings();
    keepDark(settings); fillForm(settings);
    refreshHistory();
    setInterval(refreshHistory, 30000);
    tick();
  })();
})();
