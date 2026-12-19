'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// ---- wspólny model danych ---------------------------------------------------
// currentMa / powerW: dodatnie = ładowanie, ujemne = pobór z baterii

const CHEMISTRY = { 3: 'Lead-acid', 4: 'NiCd', 5: 'NiMH', 6: 'Li-ion', 7: 'Zinc-air', 8: 'Li-poly' };
const CHEMISTRY_CODE = {
  LION: 'Li-ion', 'LI-I': 'Li-ion', LIP: 'Li-poly', LIPO: 'Li-poly', NIMH: 'NiMH',
  NICD: 'NiCd', PBAC: 'Lead-acid', NIZN: 'NiZn', RAM: 'Alkaline'
};
const chemistryName = (x) => {
  const t = text(x);
  return t ? CHEMISTRY_CODE[t.toUpperCase()] || t : null;
};

const toArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);

// Pola tekstowe WMI bywają tablicą kodów znaków
function text(x) {
  if (x == null) return null;
  if (Array.isArray(x)) {
    const s = x.map((c) => (c ? String.fromCharCode(c) : '')).join('').trim();
    return s || null;
  }
  const s = String(x).trim();
  return s || null;
}

function emptyModel() {
  return {
    present: false, level: null, state: 'unknown',
    acOnline: null, currentMa: null, powerW: null, voltageV: null,
    remainingMwh: null, fullMwh: null, designMwh: null, healthPct: null, wearPct: null,
    cycles: null, chemistry: null, temperatureC: null, name: null, manufacturer: null,
    serial: null, manufactureDate: null, lowCapacity1Mwh: null, lowCapacity2Mwh: null, criticalBias: null,
    runtimeMin: null, remainingTimeMin: null, fullTimeMin: null, chargeRemainingMin: null, chargeTotalMin: null, systemManufacturer: null, systemModel: null,
    os: `${os.type()} ${os.release()}`, host: os.hostname(), source: 'none', time: Date.now()
  };
}

// Data produkcji z WMI: 'yyyy-MM-dd', 'yyyymmdd...' albo dowolny tekst; puste i zerowe odrzucamy
function parseDate(x) {
  const t = text(x);
  if (!t) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t) || /^(\d{4})(\d{2})(\d{2})/.exec(t);
  if (m) {
    const y = +m[1];
    return y >= 1990 && y <= new Date().getFullYear() + 1 ? `${m[1]}-${m[2]}-${m[3]}` : null;
  }
  return /[1-9]/.test(t) ? t : null;
}
// Windows uses ULONG_MAX for an unavailable value; do not report it as a measurement.
const nonneg = x => num(x) != null && x >= 0 && x < 0xffffffff ? x : null;
const posOrNull = x => nonneg(x) > 0 ? x : null;
const percent = x => num(x) != null && x >= 0 && x <= 100 ? x : null;
const bool = x => typeof x === 'boolean' ? x : null;
function instanceKey(x) {
  const value = text(x && (x.InstanceName || x.DevicePath || x.DeviceID));
  if (!value) return null;
  return value.toLowerCase().replace(/^\\\\\?\\/, '').replace(/#\{[^}]+\}$/, '').replace(/#/g, '\\').replace(/_\d+$/, '');
}
function alignWindows(raw) {
  const groups = Object.fromEntries(['win32','status','full','static','cycle','ioctl'].map(k => [k, toArray(raw && raw[k]).filter(x => x && typeof x === 'object')]));
  const anchorGroup = groups.status.length ? 'status' : 'win32';
  const anchors = groups[anchorGroup].slice().sort((a,b) => (instanceKey(a)||'').localeCompare(instanceKey(b)||''));
  const multi = Object.values(groups).some(a => a.length > 1);
  if (!anchors.length) return [{ system: raw && raw.system }];
  return anchors.map(anchor => {
    const row = { system: raw && raw.system };
    const id = instanceKey(anchor);
    for (const [k, list] of Object.entries(groups)) {
      if (k === anchorGroup) { row[k] = anchor; continue; }
      const matches = id ? list.filter(x => instanceKey(x) === id) : [];
      if (matches.length === 1) row[k] = matches[0];
      // Legacy single battery readings lacking IDs can still be paired. Never pair by
      // array position when there is more than one device or conflicting IDs.
      else if (!multi && list.length === 1 && (!id || !instanceKey(list[0]))) row[k] = list[0];
    }
    row.batteryId = id || (multi ? null : 'single');
    return row;
  });
}

// ---- Windows: normalizacja surowych danych WMI -------------------------------
function normalizeWindows(raw, index = 0) {
  return normalizeWindowsRow(alignWindows(raw)[index] || {});
}
function normalizeWindowsRow(raw) {
  const index = 0;
  const m = emptyModel();
  m.source = 'windows-wmi';
  const w = toArray(raw && raw.win32)[index];
  const s = toArray(raw && raw.status)[index];
  const f = toArray(raw && raw.full)[index];
  // sterownik (IOCTL) ma pierwszeństwo, WMI uzupełnia braki
  const io = toArray(raw && raw.ioctl)[index];
  const wmiStatic = toArray(raw && raw.static)[index];
  const st = io || wmiStatic ? { ...wmiStatic } : undefined;
  for (const [k, v] of Object.entries(io || {})) if (v != null && v !== '') st[k] = v;
  const c = toArray(raw && raw.cycle)[index];
  const sys = raw && raw.system;

  if (sys) {
    m.systemManufacturer = text(sys.Manufacturer);
    m.systemModel = text(sys.Model);
    // nazwa systemu tak, jak podaje ją Windows, zamiast „Windows_NT 10.0…”
    const caption = text(sys.Os);
    if (caption) m.os = caption.replace(/^Microsoft\s+/, '') + (text(sys.Build) ? ` (kompilacja ${text(sys.Build)})` : '');
  }
  if (!w && !s) return m; // brak baterii (np. komputer stacjonarny)

  m.present = true;
  m.batteryId = raw.batteryId;
  m.name = text(w && w.Name) || text(st && st.DeviceName);
  m.manufacturer = text(st && st.ManufactureName);
  m.serial = text(st && st.SerialNumber);
  m.manufactureDate = parseDate(st && st.ManufactureDate);
  m.lowCapacity1Mwh = posOrNull(st && st.DefaultAlert1);
  m.lowCapacity2Mwh = posOrNull(st && st.DefaultAlert2);
  m.criticalBias = st && num(st.CriticalBias) != null ? st.CriticalBias : null;
  const wc = num(w && w.Chemistry);
  m.chemistry = chemistryName(st && st.Chemistry) || CHEMISTRY[wc] || null;
  // temperatura ze sterownika jest w dziesiątych częściach kelwina
  if (st && num(st.Temperature) >= 1732 && st.Temperature <= 4232) m.temperatureC = Math.round(st.Temperature - 2731.5) / 10;
  m.cycles = nonneg(c && c.CycleCount) ?? nonneg(st && st.CycleCount);

  m.fullMwh = posOrNull(f && f.FullChargedCapacity) || posOrNull(st && st.FullChargedCapacity);
  m.designMwh = posOrNull(st && st.DesignedCapacity);
  m.remainingMwh = nonneg(s && s.RemainingCapacity);
  const relative = st && num(st.Capabilities) != null && (st.Capabilities & 0x40000000) !== 0;
  if (relative) {
    // Relative-capacity batteries report dimensionless units, not mWh.
    m.remainingMwh = m.fullMwh = m.designMwh = m.lowCapacity1Mwh = m.lowCapacity2Mwh = null;
  }

  const mv = s && num(s.Voltage) > 0 && s.Voltage < 100000 ? s.Voltage : null;
  m.voltageV = mv != null ? mv / 1000 : null;

  let rateMw = null;
  if (s && !relative) {
    if (s.Charging === true && s.Discharging !== true) rateMw = nonneg(s.ChargeRate);
    else if (s.Discharging === true && s.Charging !== true) {
      const rate = nonneg(s.DischargeRate); if (rate != null) rateMw = -rate;
    } else if (s.Charging === false && s.Discharging === false && s.ChargeRate === 0 && s.DischargeRate === 0) rateMw = 0;
  }
  m.powerW = rateMw == null ? null : rateMw / 1000;
  m.currentMa = rateMw != null && mv ? (rateMw * 1000) / mv : null;
  m.acOnline = bool(s && s.PowerOnline);
  m.level = percent(w && w.EstimatedChargeRemaining);
  if (m.level == null && m.remainingMwh != null && m.fullMwh) m.level = percent(Math.round(m.remainingMwh / m.fullMwh * 100));

  if (m.fullMwh && m.designMwh) {
    m.healthPct = Math.min(100, (m.fullMwh / m.designMwh) * 100);
    m.wearPct = Math.max(0, 100 - m.healthPct);
  }

  if (s && s.Charging === true && s.Discharging !== true) m.state = 'charging';
  else if (s && s.Discharging === true && s.Charging !== true) m.state = 'discharging';
  else if (s && s.Charging === true && s.Discharging === true) m.state = 'unknown';
  else if (m.level === 100 || (w && w.BatteryStatus === 3)) m.state = 'full';
  else if (m.acOnline) m.state = 'ac';
  else m.state = 'unknown';

  const rt = w && num(w.EstimatedRunTime);
  m.runtimeMin = rt != null && rt > 0 && rt < 71582788 && m.state === 'discharging' ? rt : null;
  return m;
}

// ---- Linux: /sys/class/power_supply -----------------------------------------
function readFileNum(p) {
  try { const v = parseFloat(fs.readFileSync(p, 'utf8')); return isFinite(v) ? v : null; } catch { return null; }
}
function readFileStr(p) {
  try { return fs.readFileSync(p, 'utf8').trim() || null; } catch { return null; }
}

function readLinux(baseDir, index = 0) {
  const base = baseDir || process.env.PAKER_POWER_SUPPLY_DIR || '/sys/class/power_supply';
  const m = emptyModel();
  m.source = 'linux-sysfs';
  let entries = [];
  try { entries = fs.readdirSync(base); } catch (e) { throw new Error('sysfs: ' + e.code); }

  const bats = [];
  for (const e of entries) {
    const type = readFileStr(path.join(base, e, 'type'));
    if (type === 'Battery' && readFileStr(path.join(base, e, 'scope')) !== 'Device' && readFileNum(path.join(base, e, 'present')) !== 0) bats.push(path.join(base, e));
  }
  const bat = bats.sort()[index];
  m.batteryCount = bats.length;
  for (const e of entries) {
    const type = readFileStr(path.join(base, e, 'type'));
    if (type === 'Mains' || type === 'USB') {
      const on = readFileNum(path.join(base, e, 'online'));
      if (on != null) m.acOnline = (m.acOnline || false) || on === 1;
    }
  }
  if (!bat) return m;

  m.present = true;
  m.name = path.basename(bat);
  m.batteryId = m.name;
  m.manufacturer = readFileStr(path.join(bat, 'manufacturer'));
  m.serial = readFileStr(path.join(bat, 'serial_number'));
  m.chemistry = readFileStr(path.join(bat, 'technology'));
  const cyc = readFileNum(path.join(bat, 'cycle_count'));
  m.cycles = cyc != null && cyc >= 0 ? cyc : null;
  const temp = readFileNum(path.join(bat, 'temp'));
  m.temperatureC = temp != null ? temp / 10 : null;

  const vUv = readFileNum(path.join(bat, 'voltage_now'));
  m.voltageV = vUv != null && vUv > 0 ? vUv / 1e6 : null;
  const vDesignUv = readFileNum(path.join(bat, 'voltage_min_design')) || readFileNum(path.join(bat, 'voltage_max_design'));

  const referenceV = vDesignUv > 0 ? vDesignUv / 1e6 : m.voltageV;
  const toMwh = (energyUwh, chargeUah) => {
    if (energyUwh != null && energyUwh >= 0) return energyUwh / 1000;
    return chargeUah != null && chargeUah >= 0 && referenceV ? (chargeUah / 1000) * referenceV : null;
  };
  m.capacityEstimated = readFileNum(path.join(bat, 'energy_full')) == null || readFileNum(path.join(bat, 'energy_full_design')) == null || readFileNum(path.join(bat, 'energy_now')) == null;
  m.fullMwh = toMwh(readFileNum(path.join(bat, 'energy_full')), readFileNum(path.join(bat, 'charge_full')));
  m.designMwh = toMwh(readFileNum(path.join(bat, 'energy_full_design')), readFileNum(path.join(bat, 'charge_full_design')));
  m.remainingMwh = toMwh(readFileNum(path.join(bat, 'energy_now')), readFileNum(path.join(bat, 'charge_now')));

  m.level = percent(readFileNum(path.join(bat, 'capacity')));
  if (m.level == null && m.remainingMwh != null && m.fullMwh) m.level = percent(Math.round((m.remainingMwh / m.fullMwh) * 100));
  if (m.fullMwh && m.designMwh) {
    m.healthPct = Math.min(100, (m.fullMwh / m.designMwh) * 100);
    m.wearPct = Math.max(0, 100 - m.healthPct);
  }

  const status = (readFileStr(path.join(bat, 'status')) || '').toLowerCase();
  const pUw = readFileNum(path.join(bat, 'power_now'));
  const iUa = readFileNum(path.join(bat, 'current_now'));
  let mw = null;
  if (pUw != null) mw = Math.abs(pUw) / 1000;
  else if (iUa != null && m.voltageV) mw = (Math.abs(iUa) / 1000) * m.voltageV;

  if (status === 'charging') m.state = 'charging';
  else if (status === 'discharging') m.state = 'discharging';
  else if (status === 'full') m.state = 'full';
  else if (status === 'not charging') m.state = 'ac';
  const sign = m.state === 'charging' ? 1 : m.state === 'discharging' ? -1 : 0;
  m.powerW = mw != null && (sign !== 0 || mw === 0) ? (sign * mw) / 1000 : null;
  m.currentMa = m.powerW != null && m.voltageV ? m.powerW * 1000 / m.voltageV : null;

  if (m.state === 'discharging' && mw && m.remainingMwh) m.runtimeMin = Math.round((m.remainingMwh / mw) * 60);
  return m;
}

// ---- główny odczyt ---------------------------------------------------------
// Zwraca listę baterii (zawsze co najmniej jeden element)
async function getBatteries() {
  if (process.platform === 'win32') {
    const { readWindowsRaw } = require('./powershell');
    return allWindows(await readWindowsRaw());
  }
  if (process.platform === 'linux') {
    const first = readLinux();
    const list = [first];
    for (let i = 1; i < (first.batteryCount || 0); i++) list.push(readLinux(undefined, i));
    return list;
  }
  const m = emptyModel();
  m.source = 'unsupported';
  return [m];
}

function allWindows(raw) {
  return alignWindows(raw).map(normalizeWindowsRow);
}

module.exports = { getBatteries, allWindows, normalizeWindows, readLinux, emptyModel };
