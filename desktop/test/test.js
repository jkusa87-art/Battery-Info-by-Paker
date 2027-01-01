'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeWindows, readLinux } = require('../lib/battery');
const { SCRIPT, IOCTL_SCRIPT } = require('../lib/powershell');

// --- Windows: ładowanie ---
let m = normalizeWindows({
  win32: [{ Name: 'DELL XYZ', EstimatedChargeRemaining: 54, BatteryStatus: 6, Chemistry: 6, EstimatedRunTime: 71582788 }],
  status: { Voltage: 12000, ChargeRate: 30000, DischargeRate: 0, RemainingCapacity: 30000, PowerOnline: true, Charging: true, Discharging: false },
  full: [{ FullChargedCapacity: 50000 }],
  static: [{ DesignedCapacity: 60000, ManufactureName: 'SMP', SerialNumber: '123', DeviceName: 'DELL XYZ' }],
  cycle: [{ CycleCount: 212 }],
  system: { Manufacturer: 'Dell Inc.', Model: 'Latitude' }
});
assert.strictEqual(m.present, true);
assert.strictEqual(m.state, 'charging');
assert.strictEqual(Math.round(m.currentMa), 2500);       // 30 W / 12 V = 2,5 A
assert.strictEqual(m.powerW, 30);
assert.strictEqual(m.voltageV, 12);
assert.strictEqual(m.cycles, 212);
assert.strictEqual(m.chemistry, 'Li-ion');
assert.ok(Math.abs(m.healthPct - 83.33) < 0.01);
assert.ok(Math.abs(m.wearPct - 16.67) < 0.01);
assert.strictEqual(m.runtimeMin, null);

// --- Windows: rozładowanie, jedno-elementowe obiekty zamiast tablic ---
m = normalizeWindows({
  win32: { EstimatedChargeRemaining: 80, BatteryStatus: 1, EstimatedRunTime: 240 },
  status: { Voltage: 11400, ChargeRate: 0, DischargeRate: 9120, RemainingCapacity: 40000, PowerOnline: false, Charging: false, Discharging: true },
  full: { FullChargedCapacity: 50000 }, static: { DesignedCapacity: 50000, ManufactureName: [83, 77, 80] }, cycle: { CycleCount: 0 }
});
assert.strictEqual(m.state, 'discharging');
assert.strictEqual(Math.round(m.currentMa), -800);       // 9,12 W / 11,4 V = 0,8 A
assert.strictEqual(m.powerW, -9.12);
assert.strictEqual(m.runtimeMin, 240);
assert.strictEqual(m.manufacturer, 'SMP');
assert.strictEqual(m.cycles, 0);

// --- Windows: brak baterii ---
m = normalizeWindows({ win32: [], status: [], full: [], static: [], cycle: [], system: { Manufacturer: 'X', Model: 'Y' } });
assert.strictEqual(m.present, false);
assert.strictEqual(m.systemModel, 'Y');

// --- Linux sysfs (atrapa katalogu) ---
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-'));
const w = (rel, v) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), String(v)); };
w('BAT0/type', 'Battery'); w('BAT0/status', 'Discharging'); w('BAT0/capacity', 60);
w('BAT0/voltage_now', 12000000); w('BAT0/power_now', 12000000);
w('BAT0/energy_full', 45000000); w('BAT0/energy_full_design', 50000000); w('BAT0/energy_now', 27000000);
w('BAT0/cycle_count', 99); w('BAT0/technology', 'Li-ion');
w('AC/type', 'Mains'); w('AC/online', 0);
m = readLinux(dir);
assert.strictEqual(m.present, true);
assert.strictEqual(m.state, 'discharging');
assert.strictEqual(Math.round(m.currentMa), -1000);      // 12 W / 12 V
assert.strictEqual(m.powerW, -12);
assert.strictEqual(m.healthPct, 90);
assert.strictEqual(m.cycles, 99);
assert.strictEqual(m.acOnline, false);
assert.strictEqual(m.runtimeMin, 135);                   // 27 Wh / 12 W
fs.rmSync(dir, { recursive: true, force: true });

// --- skrypt PowerShell ma wszystkie klasy WMI ---
for (const cls of ['Win32_Battery', 'BatteryStatus', 'BatteryFullChargedCapacity', 'BatteryStaticData', 'BatteryCycleCount'])
  assert.ok(SCRIPT.includes(cls), cls);

// --- nowe pola: data produkcji, progi, Critical Bias (dane jak w BatteryInfoView) ---
m = normalizeWindows({
  win32: [{ EstimatedChargeRemaining: 97 }],
  status: { Voltage: 16322, DischargeRate: 12731, RemainingCapacity: 47830, PowerOnline: false, Discharging: true },
  full: [{ FullChargedCapacity: 49450 }],
  static: [{ DesignedCapacity: 55670, DefaultAlert1: 1482, DefaultAlert2: 4940, CriticalBias: 0, ManufactureDate: '2023-05-17' }],
  cycle: [{ CycleCount: 0 }]
});
assert.strictEqual(m.lowCapacity1Mwh, 1482);
assert.strictEqual(m.lowCapacity2Mwh, 4940);
assert.strictEqual(m.criticalBias, 0);
assert.strictEqual(m.manufactureDate, '2023-05-17');
assert.strictEqual(Math.round(m.currentMa), -780);       // zgodnie z zrzutem BatteryInfoView
assert.ok(Math.abs(m.healthPct - 88.83) < 0.01);
m = normalizeWindows({ win32: [{}], status: { Voltage: 12000 }, static: [{ ManufactureDate: '' }] });
assert.strictEqual(m.manufactureDate, null);
m = normalizeWindows({ win32: [{}], status: { Voltage: 12000 }, static: [{ ManufactureDate: '00000000' }] });
assert.strictEqual(m.manufactureDate, null);

// --- estymator czasów ---
const { createEstimator } = require('../lib/estimator');
{
  const est = createEstimator();
  const mk = (mwh) => ({ present: true, state: 'discharging', remainingMwh: mwh, fullMwh: 50000, powerW: -12 });
  let r = est.apply(mk(30000), 0);
  assert.ok(Math.abs(r.remainingTimeMin - 150) < 0.1);          // zapasowo z mocy: 30 Wh / 12 W
  est.apply(mk(29800), 15000);
  r = est.apply(mk(29600), 31000);                               // 400 mWh / 31 s -> ok. 774 mWh/min
  assert.ok(r.remainingTimeMin > 35 && r.remainingTimeMin < 40, String(r.remainingTimeMin));
  const ch = createEstimator();
  const mc = (mwh) => ({ present: true, state: 'charging', remainingMwh: mwh, fullMwh: 50000, powerW: 30 });
  r = ch.apply(mc(20000), 0);
  assert.ok(Math.abs(r.chargeRemainingMin - 60) < 0.1);          // 30 Wh / 30 W
  assert.ok(Math.abs(r.chargeTotalMin - 100) < 0.1);
  assert.strictEqual(r.remainingTimeMin, null);
  r = est.apply({ present: false }, 40000);
  assert.strictEqual(r.remainingTimeMin, null);
}

// --- sesje ładowania ---
const { createSessionTracker } = require('../lib/sessions');
{
  const t = createSessionTracker();
  const c = (lvl, ma, w, mwh) => ({ present: true, state: 'charging', level: lvl, currentMa: ma, powerW: w, remainingMwh: mwh });
  assert.strictEqual(t.update(c(50, 2000, 24, 25000), 0), null);
  t.update(c(55, 3000, 36, 27500), 60000);
  t.update(c(60, 2500, 30, 30000), 120000);
  const s = t.update({ present: true, state: 'discharging', level: 60 }, 180000);
  assert.strictEqual(s.minutes, 3);
  assert.strictEqual(s.peakMa, 3000);
  assert.strictEqual(s.avgMa, 2500);
  assert.strictEqual(s.peakW, 36);
  assert.strictEqual(s.addedMwh, 5000);
  assert.strictEqual(s.startLevel, 50);
  // zbyt krótka sesja jest pomijana
  t.update(c(60, 2000, 20, 30000), 0);
  assert.strictEqual(t.update({ present: true, state: 'full', level: 60 }, 20000), null);
}

// --- alarmy ---
const { createAlerts } = require('../lib/alerts');
{
  const a = createAlerts();
  const cfg = { enabled: true, highPct: 80, lowPct: 20 };
  const b = (state, level) => ({ present: true, state, level });
  assert.strictEqual(a.check(b('charging', 79), cfg).length, 0);
  assert.strictEqual(a.check(b('charging', 80), cfg)[0].id, 'high');
  assert.strictEqual(a.check(b('charging', 85), cfg).length, 0);   // tylko raz
  assert.strictEqual(a.check(b('discharging', 25), cfg).length, 0);
  assert.strictEqual(a.check(b('discharging', 20), cfg)[0].id, 'low');
  assert.strictEqual(a.check(b('discharging', 19), cfg).length, 0);
  assert.strictEqual(a.check(b('discharging', 15), { ...cfg, enabled: false }).length, 0);
}

// --- ustawienia, historia zdrowia i dziennik CSV ---
const { createStore, sanitizeSettings, recordHealth } = require('../lib/store');
const logger = require('../lib/logger');
{
  const s = sanitizeSettings({ alerts: { enabled: true, highPct: 500, lowPct: -4 }, log: { enabled: true, intervalSec: 1 }, alwaysOnTop: 1 });
  assert.strictEqual(s.alerts.highPct, 100);
  assert.strictEqual(s.alerts.lowPct, 3);
  assert.strictEqual(s.log.intervalSec, 5);
  assert.strictEqual(s.alwaysOnTop, true);
  assert.strictEqual(sanitizeSettings(null).alerts.enabled, false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pst-'));
  const st = createStore(tmp);
  assert.strictEqual(st.loadSettings().alerts.highPct, 80);
  st.saveSettings({ alerts: { enabled: true, highPct: 90, lowPct: 15 } });
  assert.strictEqual(st.loadSettings().alerts.highPct, 90);

  const list = [];
  const mm = { present: true, healthPct: 88.83, fullMwh: 49450, cycles: 0 };
  assert.strictEqual(recordHealth(list, mm, Date.parse('2026-12-13T10:00:00')), true);
  assert.strictEqual(recordHealth(list, mm, Date.parse('2026-12-13T20:00:00')), false);  // ten sam dzień
  assert.strictEqual(recordHealth(list, mm, Date.parse('2026-12-14T10:00:00')), true);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].healthPct, 88.8);

  logger.append(st.logFile, { state: 'charging', level: 54, currentMa: 2500, powerW: 30, voltageV: 12, remainingMwh: 30000, fullMwh: 50000, healthPct: 83.3 }, 0);
  logger.append(st.logFile, { state: 'discharging', level: 53, currentMa: -800, powerW: -9.12, voltageV: 11.4 }, 30000);
  const lines = fs.readFileSync(st.logFile, 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 3);                           // nagłówek + 2 wiersze
  assert.ok(lines[0].startsWith('czas,status'));
  assert.strictEqual(lines[1], '1970-01-01T00:00:00.000Z,charging,54,2500,30.00,12.000,30000,50000,83.3');
  assert.strictEqual(lines[2].split(',').length, 9);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// --- skrypt PowerShell pobiera też nowe pola ---
for (const f of ['DefaultAlert1', 'DefaultAlert2', 'CriticalBias', 'ManufactureDate']) assert.ok(SCRIPT.includes(f), f);

// --- HP: brak BatteryStaticData, dane ze sterownika (wartości jak w BatteryInfoView) ---
m = normalizeWindows({
  win32: [{ EstimatedChargeRemaining: 14, Chemistry: 2 }],
  status: { Voltage: 14744, ChargeRate: 32131, RemainingCapacity: 9265, PowerOnline: true, Charging: true },
  full: [{ FullChargedCapacity: 65120 }], static: [], cycle: [],
  ioctl: [{ Chemistry: 'LION', DesignedCapacity: 65120, DefaultAlert1: 1480, DefaultAlert2: 2960, CycleCount: 0, ManufactureName: 'Hewlett-Packard' }]
});
assert.strictEqual(m.designMwh, 65120);
assert.strictEqual(m.healthPct, 100);
assert.strictEqual(m.chemistry, 'Li-ion');
assert.strictEqual(m.lowCapacity1Mwh, 1480);
assert.strictEqual(m.lowCapacity2Mwh, 2960);
assert.strictEqual(m.cycles, 0);
assert.strictEqual(m.manufacturer, 'Hewlett-Packard');
assert.strictEqual(Math.round(m.currentMa), 2179);

// --- na Windows (CI) skrypt IOCTL musi się skompilować i uruchomić ---
if (process.platform === 'win32') {
  const wmi = require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { encoding: 'utf8' });
  assert.ok(Array.isArray(JSON.parse(wmi.trim()).status));
  const enc = Buffer.from(IOCTL_SCRIPT, 'utf16le').toString('base64');
  const out = require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], { encoding: 'utf8' });
  assert.ok(Array.isArray(JSON.parse(out.trim())));
  const energy = require('../lib/pcpower').ENERGY_SCRIPT;
  const eout = require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(energy, 'utf16le').toString('base64')], { encoding: 'utf8' });
  assert.ok(Array.isArray(JSON.parse(eout.trim())));
  const boot = require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(require('../lib/boottime').SCRIPT, 'utf16le').toString('base64')], { encoding: 'utf8' });
  assert.ok(!boot.trim() || Number(boot.trim()) > 0);
}

// --- nazwa systemu z Windows ---
m = normalizeWindows({ system: { Manufacturer: 'HP', Model: 'HP ENVY', Os: 'Microsoft Windows 10 Pro', Build: '19045' } });
assert.strictEqual(m.os, 'Windows 10 Pro (kompilacja 19045)');
assert.strictEqual(m.systemModel, 'HP ENVY');

// --- dwie baterie, tłumaczenia, raporty ---
{
  const { allWindows } = require('../lib/battery');
  const two = allWindows({ status: [{ InstanceName: 'BAT0_0', Voltage: 12000 }, { InstanceName: 'BAT1_0', Voltage: 11000 }], full: [{ InstanceName: 'BAT1_0', FullChargedCapacity: 2000 }, { InstanceName: 'BAT0_0', FullChargedCapacity: 1000 }] });
  assert.strictEqual(two.length, 2);
  assert.strictEqual(two[1].fullMwh, 2000);

  const { DICT, pickLang, translator } = require('../lib/i18n');
  assert.strictEqual(Object.keys(DICT).length, 31);
  const keys = Object.keys(DICT.en).sort().join();
  for (const [code, d] of Object.entries(DICT)) assert.strictEqual(Object.keys(d).sort().join(), keys, code);
  assert.strictEqual(pickLang('', 'pl-PL'), 'pl');
  assert.strictEqual(pickLang('', 'zh-TW'), 'zh-TW');
  assert.strictEqual(pickLang('de', 'pl'), 'de');
  assert.strictEqual(pickLang('', 'xx'), 'en');
  assert.strictEqual(translator('pl')('loT', 15), 'Niski poziom baterii: 15%');

  const report = require('../lib/report');
  const b = normalizeWindows({ win32: [{ Name: '<x>' }], status: { Voltage: 14744, RemainingCapacity: 9265 } });
  for (const code of Object.keys(DICT)) assert.ok(report.build('txt', [b], code).includes('Battery & Power Info by Paker'), code);
  assert.ok(report.build('html', [b], 'pl').includes('&lt;x&gt;'));
  assert.ok(report.build('csv', [b], 'en').includes('"9,265 mWh · ≈628 mAh"'));
  assert.deepStrictEqual(report.parseArgs(['app.exe', '/sHtml', 'a.html']), { format: 'html', file: 'a.html' });
  assert.strictEqual(report.parseArgs(['app.exe']), null);
}

const sanitize = require('../lib/store').sanitizeSettings;
// --- komputer bez baterii: pobór mocy ---
{
  const pc = require('../lib/pcpower');
  const meter = [{ Name: 'RAPL_Package0_PKG', Power: 23500 }, { Name: 'RAPL_Package0_PP0', Power: 9000 }, { Name: '_Total', Power: 32500 }];
  assert.strictEqual(pc.parseEnergyMeter(JSON.stringify(meter)), 23.5);
  assert.strictEqual(pc.parseEnergyMeter('[]'), null);
  assert.strictEqual(pc.parseEnergyMeter(''), null);
  assert.deepStrictEqual(pc.parseNvidia('NVIDIA GeForce GTX 1650, 12.34\r\n'), { watts: 12.34, name: 'NVIDIA GeForce GTX 1650' });
  assert.strictEqual(pc.parseNvidia('GeForce GT 710, [N/A]\n').watts, null);
  assert.strictEqual(pc.estimateCpuW(0, 100), 15);
  assert.strictEqual(pc.estimateCpuW(100, 100), 100);

  const { translator } = require('../lib/i18n');
  const rows = require('../renderer/rows').create(translator('pl'), 'pl')
    .rows({ pc: { totalW: 30, cpuW: 20, gpuW: 10, loadPct: 5, estimated: true } });
  assert.strictEqual(rows[0][2], '≈30,0 W (szacunek)');
  assert.strictEqual(sanitize({ cpuMaxW: 9999 }).cpuMaxW, 500);
  assert.strictEqual(sanitize(null).cpuMaxW, 65);
  assert.strictEqual(sanitize(null).cpuMaxBatW, 28);

  // laptop na zasilaczu: procesor i grafika jako osobne wiersze, bez sumy udającej pobór całości
  const lap = require('../renderer/rows').create(translator('pl'), 'pl')
    .rows({ state: 'charging', acOnline: true, chips: { cpuW: 9.8, gpuW: null, estimated: true } });
  assert.strictEqual(lap.find((r) => r[0] === 'cpu')[2], '≈9,8 W');
  assert.ok(!lap.some((r) => r[0] === 'gpu'));

  // przepływy: ładowanie, praca na baterii, za słaby zasilacz
  const F = require('../renderer/rows').create(translator('pl'), 'pl').flows;
  const chips = { cpuW: 10, gpuW: 2, restW: 8, estimated: true };
  let f = F({ state: 'charging', acOnline: true, powerW: 30, chips });
  assert.deepStrictEqual([f.ac.w, f.bat.w, f.dev.w, f.rest.w], [50, 30, 20, 8]);
  f = F({ state: 'discharging', acOnline: false, powerW: -25, chips });
  assert.deepStrictEqual([f.ac, f.bat.w, f.dev.w, f.dev.est, f.rest?.w], [null, 25, 25, false, undefined]); // szacunku nie dzielimy
  assert.strictEqual(F({ state: 'discharging', acOnline: false, powerW: -25, chips: { ...chips, estimated: false } }).rest.w, 13);
  f = F({ state: 'discharging', acOnline: true, powerW: -5, chips });
  assert.deepStrictEqual([f.ac.w, f.bat.w, f.dev.w], [15, 5, 20]);
  f = F({ state: 'charging', acOnline: true, powerW: 30 }); // jeszcze bez odczytu procesora
  assert.deepStrictEqual([f.ac, f.bat.w, f.dev], [null, 30, null]);
  assert.strictEqual(pc.learnRest(null, 20, 12), 8);
  assert.strictEqual(pc.learnRest(8, 30, 12), 9);
  assert.strictEqual(pc.learnRest(8, 0, 12), 8);
}

// --- zużycie i koszt ---
{
  const { createUsage } = require('../lib/usage');
  const u = createUsage(null);
  const t0 = new Date(2026, 11, 16, 12, 0, 0).getTime(), boot = t0 - 3600000;
  for (let i = 0; i <= 360; i++) u.add(100, t0 + i * 10000, boot + (i % 2) * 500); // 1 h po 100 W
  u.add(100, t0 + 2 * 3600000, boot); // przerwa nie jest doliczana
  let s = u.summary(t0 + 2 * 3600000);
  assert.ok(Math.abs(s.boot.wh - 100) < 1e-6 && Math.abs(s.today.wh - 100) < 1e-6);
  assert.strictEqual(Math.round(s.boot.sec), 3600);
  // nowy start komputera zeruje „od włączenia”, reszta zostaje; po 40 dniach wypada z 30 dni
  const later = t0 + 40 * 86400000;
  const u2 = createUsage(JSON.parse(JSON.stringify(u.data())));
  u2.add(50, later, later - 1000);
  s = u2.summary(later);
  assert.strictEqual(s.boot.wh, 0);
  assert.strictEqual(s.d30.wh, 0);
  assert.ok(Math.abs(s.all.wh - 100) < 1e-6);

  const ser = u.summary(t0 + 2 * 3600000).series;
  assert.deepStrictEqual([ser.hours.length, ser.days.length, ser.months.length], [24, 30, 12]);
  for (const list of [ser.hours, ser.days, ser.months]) assert.ok(Math.abs(list.reduce((a, p) => a + p.wh, 0) - 100) < 1e-6);
  assert.ok(Math.abs(ser.days[29].wh - 100) < 1e-6);

  const { translator } = require('../lib/i18n');
  const R = require('../renderer/rows').create(translator('pl'), 'pl');
  const row = R.usageRows({ ...u.summary(t0), price: 1.1, currency: 'zł' })[0];
  assert.deepStrictEqual(row.slice(1), ['Od włączenia', '100,0 Wh', '0,11 zł', '1 h 0 min']);
  const set = require('../lib/store').sanitizeSettings({ price: '0,95', restW: -5, currency: ' EUR ' });
  assert.deepStrictEqual([set.price, set.restW, set.currency], [0.95, 0, 'EUR']);
}

// --- regresje: brak czujnika, sentinel, kolejność WMI, względna pojemność ---
{
  const { allWindows } = require('../lib/battery');
  const unknown = normalizeWindows({ status: { Voltage: 12000, Charging: true, RemainingCapacity: 0xffffffff }, win32: { EstimatedChargeRemaining: 255 } });
  assert.strictEqual(unknown.powerW, null);
  assert.strictEqual(unknown.currentMa, null);
  assert.strictEqual(unknown.level, null);
  assert.strictEqual(unknown.acOnline, null);
  assert.strictEqual(unknown.remainingMwh, null);
  const zero = normalizeWindows({ status: { Voltage: 12000, Charging: false, Discharging: false, ChargeRate: 0, DischargeRate: 0, RemainingCapacity: 0 } });
  assert.strictEqual(zero.powerW, 0);
  assert.strictEqual(zero.remainingMwh, 0);
  const relative = normalizeWindows({ status: { Charging: true, ChargeRate: 300, RemainingCapacity: 70 }, static: { Capabilities: 0x40000000, DesignedCapacity: 100, FullChargedCapacity: 100 } });
  assert.strictEqual(relative.designMwh, null);
  assert.strictEqual(relative.powerW, null);
  const unknownIds = allWindows({ status: [{ Voltage: 12000 }, { Voltage: 9000 }], full: [{ FullChargedCapacity: 1000 }, { FullChargedCapacity: 2000 }] });
  assert.ok(unknownIds.every(x => x.fullMwh === null));
  const est = createEstimator();
  const b = (id, remainingMwh) => ({ present: true, state: 'discharging', batteryId: id, remainingMwh, fullMwh: 50000, powerW: -12 });
  est.apply(b('one', 30000), 0);
  assert.strictEqual(est.apply(b('two', 10000), 31000).estimateSource, 'power');
  assert.strictEqual(est.apply(b('two', 9000), 300000).estimateSource, 'power');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paker-history-'));
  try {
    const st = createStore(dir);
    fs.writeFileSync(path.join(dir, 'sessions.json'), '{"bad": true}');
    assert.deepStrictEqual(st.loadSessions(), []);
    fs.writeFileSync(path.join(dir, 'health.json'), '[null, {"date":"2026-12-19","healthPct":90}]');
    assert.strictEqual(st.loadHealth().length, 1);
    st.saveHealth(st.loadHealth());
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'health.json'))).version, 1);
    assert.strictEqual(st.loadHealth().length, 1);
    fs.writeFileSync(st.logFile, Buffer.alloc(2_000_000));
    logger.append(st.logFile, { state: 'unknown' });
    assert.ok(fs.existsSync(path.join(dir, 'battery-log.old.csv')));
    assert.ok(fs.readFileSync(st.logFile, 'utf8').startsWith(logger.HEADER));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// --- baterie podłączonych urządzeń ---
{
  const dv = require('../lib/devices');
  const box = '{11111111-2222-3333-4444-555555555555}';
  const raw = { nodes: [
    { id: 'BTHENUM\\DEV_AABBCCDDEEFF\\7&1', name: 'WH-1000XM4', cls: 'Bluetooth', box, bat: null, con: true },
    { id: 'BTHENUM\\{0000111E-0000-1000-8000-00805F9B34FB}_X\\7&1', name: 'WH-1000XM4 Hands-Free AG', cls: 'System', box, bat: 70, con: null },
    { id: 'BTHLE\\DEV_112233445566\\7&2', name: 'MX Master', cls: 'Bluetooth', box: '', bat: 15, con: true },
    { id: 'BTHLE\\DEV_665544332211\\7&3', name: 'Off Mouse', cls: 'Bluetooth', box: '{9}', bat: 90, con: false },
    { id: 'BTHLE\\DEV_010101010101\\7&3', name: 'No level', cls: 'Bluetooth', box: '{8}', bat: null, con: true }
  ], pads: [{ n: 1, type: 3, level: 1 }, { n: 2, type: 1, level: 3 }] };
  const l = dv.normalizeWindows(raw);
  assert.deepStrictEqual(l.map((d) => [d.name, d.kind, d.percent, d.level]), [['MX Master', 'other', 15, null], ['WH-1000XM4', 'headphones', 70, null], ['Xbox Controller 1', 'pad', null, 'low']]);
  assert.deepStrictEqual(dv.normalizeWindows({ nodes: null, pads: null }), []);
  assert.deepStrictEqual(dv.normalizeWindows(null), []);
  // USB HID z baterią według normy: kilka części jednego urządzenia, bez powtórki tego, co już jest z Bluetooth
  const u = '{22222222-2222-3333-4444-555555555555}', hid = (id, b, page, usage, percent, charging, name = '') => ({ id, name, box: b, page, usage, percent, charging });
  const h = dv.normalizeWindows({ nodes: raw.nodes, pads: [], hids: [
    hid('HID\\A&1', u, 1, 6, null, null, 'HID Keyboard Device'), hid('HID\\A&2', u, 1, 2, null, null), hid('HID\\A&3', u, 65280, 1, 64, true, 'Wireless Receiver'),
    hid('HID\\B', box, 1, 2, 71, null, 'WH-1000XM4'), hid('HID\\C', '{9}', 1, 2, 90, null, 'Off Mouse'),
    hid('HID\\D', '', 11, 5, 30, false, ''), hid('HID\\E', '{7}', 1, 6, null, null, 'Cable keyboard'), null] });
  assert.deepStrictEqual(h.map((d) => [d.name, d.kind, d.percent, d.charging]), [['MX Master', 'other', 15, null], ['USB', 'headphones', 30, false], ['WH-1000XM4', 'headphones', 70, null], ['Wireless Receiver', 'mouse', 64, true]]);
  const check = dv.createDeviceAlerts();
  const at = (percent, charging) => check([{ key: 'a', name: 'A', percent, charging }], true, 20).length;
  assert.deepStrictEqual([at(25), at(20), at(19), at(23), at(30), at(20), at(10, true), at(10)], [0, 1, 0, 0, 0, 1, 0, 1]);
  assert.strictEqual(check([{ key: 'b', percent: 1 }], false, 20).length, 0);
  for (const percent of [0, 7, 45, 100]) assert.strictEqual(dv.badge({ percent }).buffer.length, 32 * 32 * 4);
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'paker-dev-'));
  const put = (e, o) => { fs.mkdirSync(path.join(d2, e)); for (const [k, v] of Object.entries(o)) fs.writeFileSync(path.join(d2, e, k), v + '\n'); };
  put('BAT0', { type: 'Battery', capacity: 50 });
  put('hidpp_battery_0', { type: 'Battery', scope: 'Device', capacity: 64, status: 'Discharging', model_name: 'Wireless Mouse M720', online: 1 });
  put('hidpp_battery_1', { type: 'Battery', scope: 'Device', capacity_level: 'Low', model_name: 'Keyboard K270', online: 1 });
  assert.deepStrictEqual(dv.readLinux(d2).map((d) => [d.kind, d.percent, d.level]), [['mouse', 64, null], ['keyboard', null, 'low']]);
  fs.rmSync(d2, { recursive: true, force: true });
  assert.deepStrictEqual(sanitizeSettings({}).devices, { tray: true, low: true });
  assert.deepStrictEqual(sanitizeSettings({ devices: { tray: false } }).devices, { tray: false, low: false });
  if (process.platform === 'win32') dv.getDevices().then((x) => { assert.ok(Array.isArray(x)); console.log('Urządzenia:', x.length); dv.stopDevices(); }, (e) => { console.error(e); process.exit(1); });
}

// --- program pomocniczy z odczytem urządzeń ---
{
  const { createHelper } = require('../lib/devhelper');
  (async () => {
    const ok = createHelper(process.execPath, ['-e', "process.stdin.on('data',()=>console.log('[]'))"], 20000);
    assert.deepStrictEqual(await ok.read(), []); assert.deepStrictEqual(await ok.read(), []); ok.stop();
    await assert.rejects(createHelper(process.execPath, ['-e', 'process.exit(1)'], 20000).read());
    await assert.rejects(createHelper(process.execPath, ['-e', 'setTimeout(()=>{},9e4)'], 300).read(), /timeout/);
    await assert.rejects(createHelper('/nie/ma', [], 1000).read());
    await assert.rejects(createHelper(null).read());
  })().then(() => { console.log('Program pomocniczy: OK'); }, (e) => { console.error(e); process.exit(1); });
}

// --- ocena stanu baterii i objawy usterki ---
{
  const { createFaults } = require('../lib/faults');
  const { DICT, translator } = require('../lib/i18n');
  const rowsLib = require('../renderer/rows');
  const R = rowsLib.create(translator('pl'), 'pl');
  const bat = (o) => ({ present: true, healthPct: 100, ...o });
  assert.strictEqual(R.condition(bat({ healthPct: 37.5 })).level, 'bad');
  assert.match(R.condition(bat({ healthPct: 37.5 })).lines[0], /38%.*Zalecana wymiana/);
  assert.strictEqual(R.condition(bat({ healthPct: 65 })).level, 'worn');
  for (const h of [80, 100, null, NaN]) assert.deepStrictEqual(R.condition(bat({ healthPct: h })), { level: null, short: null, lines: [] });
  assert.strictEqual(R.condition({ present: false, healthPct: 10 }).level, null);
  assert.strictEqual(R.condition(bat({ faults: { stuck: Date.now(), drop: 0 } })).lines.length, 1);
  for (const l of Object.keys(DICT)) for (const k of ['cReplace', 'cWorn', 'cReplaceT', 'cWornT', 'cStuckT', 'cDropT']) assert.ok(DICT[l][k] && /T$/.test(k) === DICT[l][k].includes('{0}'), l + ' ' + k);
  const run = (f, n, step, make) => { let hit = false; for (let i = 0; i < n; i++) hit = f.update({ present: true, name: 'A', serial: '1', designMwh: 40000, time: 1e12 + i * step, ...make(i) }) || hit; return hit; };
  let f = createFaults();
  assert.ok(run(f, 700, 3000, () => ({ level: 0, acOnline: true, state: 'charging' })));       // 35 minut na 0%
  assert.ok(f.active(1e12 + 3e6).stuck && !f.active(1e12 + 31 * 86400000 + 3e6).stuck);
  assert.ok(createFaults(f.data()).active(1e12 + 3e6).stuck);                                    // zostaje po ponownym uruchomieniu
  f.update({ present: true, name: 'B', serial: '2', designMwh: 40000, time: 1e12 + 4e6, level: 90, acOnline: true, state: 'full' });
  assert.ok(!f.active(1e12 + 4e6).stuck);                                                        // nowa bateria
  assert.ok(!run(createFaults(), 700, 3000, (i) => ({ level: Math.floor(i / 60), acOnline: true, state: 'charging' })));  // ładuje się normalnie
  assert.ok(!run(createFaults(), 20, 600000, () => ({ level: 0, acOnline: true, state: 'charging' })));                   // przerwy w pomiarach
  assert.ok(run(createFaults(), 10, 3000, (i) => ({ level: i < 5 ? 60 : 30, acOnline: false, state: 'discharging' })));
  assert.ok(!run(createFaults(), 400, 3000, (i) => ({ level: 100 - Math.floor(i / 10), acOnline: false, state: 'discharging' })));
  console.log('Stan baterii: OK');
}

console.log('Wszystkie testy przeszły.');
