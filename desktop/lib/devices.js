'use strict';
// Baterie urządzeń podłączonych do komputera (słuchawki, mysz, klawiatura, pad).
// Windows: PakerDevices.exe (Bluetooth, pady XInput i USB HID z baterią opisaną według normy); zapasowo skrypt niżej (Bluetooth i pady).
// Linux: wpisy jądra /sys/class/power_supply z zakresem „Device”.
const fs = require('fs');
const path = require('path');

const SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$bat = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$con = '{83DA6326-97A6-4088-9453-A1923F573B29} 15'
$box = 'DEVPKEY_Device_ContainerId'
$nodes = @()
$all = @(Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match '^(BTHENUM|BTHLE|BTHLEDEVICE|BTHHFENUM)\\|^HID\\\{0000(1124|1812)-' })
if ($all.Count) {
  $props = @{}
  Get-PnpDeviceProperty -InstanceId $all.InstanceId -KeyName $bat,$con,$box | ForEach-Object {
    if (-not $props[$_.InstanceId]) { $props[$_.InstanceId] = @{} }
    if ($_.Type -ne 'Empty') { $props[$_.InstanceId][$_.KeyName] = $_.Data }
  }
  foreach ($d in $all) {
    $p = $props[$d.InstanceId]; if (-not $p) { $p = @{} }
    $nodes += [ordered]@{ id = $d.InstanceId; name = $d.FriendlyName; cls = $d.Class; box = [string]$p[$box]; bat = $p[$bat]; con = $p[$con] }
  }
}
$pads = @()
try {
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class PakerPad {
  [StructLayout(LayoutKind.Sequential)] public struct Info { public byte Type; public byte Level; }
  [DllImport("xinput1_4.dll")] public static extern uint XInputGetBatteryInformation(uint user, byte dev, out Info info);
}
'@
for ($i = 0; $i -lt 4; $i++) {
  $b = New-Object PakerPad+Info
  if ([PakerPad]::XInputGetBatteryInformation($i, 0, [ref]$b) -eq 0) { $pads += [ordered]@{ n = $i + 1; type = [int]$b.Type; level = [int]$b.Level } }
}
} catch { }
ConvertTo-Json -InputObject ([ordered]@{ nodes = @($nodes); pads = @($pads) }) -Depth 4 -Compress
`;

const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const LEVELS = ['low', 'low', 'medium', 'full']; // XInput: 0 pusta, 1 niska, 2 średnia, 3 pełna

function kindOf(name, group) {
  const n = String(name || '');
  if (/controller|gamepad|dualsense|dualshock|joy-?con|\bpad\b/i.test(n)) return 'pad';
  if (group.some((x) => /mouse/i.test(x.cls || '')) && !group.some((x) => /keyboard/i.test(x.cls || ''))) return 'mouse';
  if (/mouse|mysz/i.test(n)) return 'mouse';
  if (group.some((x) => /keyboard/i.test(x.cls || '')) || /keyboard|klawiatura/i.test(n)) return 'keyboard';
  // A2DP, HSP i HFP: urządzenia dźwiękowe
  if (group.some((x) => /\{0000(110b|1108|111e)-/i.test(x.id || '')) || /headset|headphone|buds|słuchawk/i.test(n)) return 'headphones';
  return 'other';
}

// Rodzaj urządzenia z głównego użycia HID: strona 1 (mysz, pad, klawiatura) albo 11 (telefonia, czyli słuchawki z mikrofonem)
const HID_KIND = { '1:2': 'mouse', '1:4': 'pad', '1:5': 'pad', '1:6': 'keyboard' };
const hidKind = (x) => HID_KIND[`${x.page}:${x.usage}`] || (x.page === 11 ? 'headphones' : null);
const noBox = (box) => /^\{?0{8}-|^$/.test(box || ''); // brak albo wspólny identyfikator samego komputera

// Jedno urządzenie USB to zwykle kilka części HID; łączy je identyfikator „box”.
function readHids(hids, taken) {
  const groups = new Map();
  for (const x of list(hids)) {
    if (!x || !x.id) continue;
    const key = noBox(x.box) ? x.id : x.box;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  const out = [];
  for (const [key, g] of groups) {
    const b = g.find((x) => Number.isInteger(x.percent) && x.percent >= 0 && x.percent <= 100);
    if (!b || taken.has(key)) continue; // to samo urządzenie już odczytane przez Bluetooth
    const name = String(b.name || '').trim() || 'USB', byName = kindOf(name, []);
    const kinds = g.map(hidKind);
    // Odbiorniki myszy i słuchawek często zgłaszają też klawiaturę (klawisze multimedialne), więc ona jest na końcu.
    const kind = byName !== 'other' ? byName : ['pad', 'headphones', 'mouse', 'keyboard'].find((k) => kinds.includes(k)) || 'other';
    out.push({ key, name, kind, percent: b.percent, level: null, charging: typeof b.charging === 'boolean' ? b.charging : null });
  }
  return out;
}

function normalizeWindows(raw) {
  const groups = new Map();
  for (const x of list(raw && raw.nodes)) {
    if (!x || !x.id) continue;
    const mac = /DEV_([0-9A-F]{12})/i.exec(x.id) || /[&_]([0-9A-F]{12})(?:_|$)/i.exec(x.id);
    const box = noBox(x.box) ? (mac ? mac[1].toUpperCase() : x.id) : x.box;
    if (!groups.has(box)) groups.set(box, []);
    groups.get(box).push(x);
  }
  const out = [];
  for (const [key, g] of groups) {
    const levels = g.map((x) => x.bat).filter((v) => Number.isInteger(v) && v >= 0 && v <= 100);
    if (!levels.length) continue;
    const con = g.map((x) => x.con).filter((v) => typeof v === 'boolean');
    if (con.length && !con.includes(true)) continue; // sparowane, ale niepołączone: Windows podaje stary poziom
    const head = g.find((x) => /^BTH(ENUM|LE)\\DEV_/i.test(x.id)) || g[0];
    const name = String(head.name || '').replace(/ (Hands-Free( AG)?|Stereo|Avrcp Transport).*$/i, '').trim() || 'Bluetooth';
    out.push({ key, name, kind: kindOf(name, g), percent: Math.min(...levels), level: null, charging: null });
  }
  const offline = [...groups].filter(([, g]) => g.some((x) => x.con === false) && !g.some((x) => x.con === true)).map(([key]) => key);
  out.push(...readHids(raw && raw.hids, new Set([...out.map((d) => d.key), ...offline])));
  const known = out.some((d) => d.kind === 'pad');
  for (const p of list(raw && raw.pads)) {
    if (known || !p || (p.type !== 2 && p.type !== 3) || !LEVELS[p.level]) continue; // 1 = na kablu, 255 = nieznane
    out.push({ key: `xinput-${p.n}`, name: `Xbox Controller ${p.n}`, kind: 'pad', percent: null, level: LEVELS[p.level], charging: null });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function readLinux(base = process.env.PAKER_POWER_SUPPLY_DIR || '/sys/class/power_supply') {
  const read = (e, f) => { try { return fs.readFileSync(path.join(base, e, f), 'utf8').trim(); } catch { return ''; } };
  let entries = [];
  try { entries = fs.readdirSync(base); } catch { return []; }
  const out = [];
  for (const e of entries.sort()) {
    if (read(e, 'scope') !== 'Device' || read(e, 'type') !== 'Battery' || read(e, 'online') === '0') continue;
    const pct = read(e, 'capacity') === '' ? null : Number(read(e, 'capacity'));
    const level = { critical: 'low', low: 'low', normal: 'medium', high: 'high', full: 'full' }[read(e, 'capacity_level').toLowerCase()] || null;
    const percent = Number.isInteger(pct) && pct >= 0 && pct <= 100 ? pct : null;
    if (percent == null && !level) continue;
    const name = read(e, 'model_name') || e;
    const kind = kindOf(`${name} ${/controller|gamepad/i.test(e) ? 'gamepad' : ''}`, []);
    out.push({ key: e, name, kind, percent, level: percent == null ? level : null, charging: read(e, 'status') === 'Charging' });
  }
  return out;
}

let helper = null, failures = 0;
const stopDevices = () => { if (helper) helper.stop(); };
async function getDevices() {
  if (process.platform === 'win32') {
    const h = require('./devhelper');
    helper = helper || h.createHelper();
    if (helper.available && failures < 3) {
      try { const l = normalizeWindows(await helper.read()); failures = 0; return l; } catch { failures++; }
    }
  }
  if (process.platform === 'win32') return normalizeWindows(await require('./powershell').run(SCRIPT, 40000));
  return process.platform === 'linux' ? readLinux() : [];
}

// Jedno powiadomienie na rozładowanie; następne dopiero, gdy poziom wróci powyżej progu.
function createDeviceAlerts() {
  const fired = new Set();
  return (devices, on, low) => {
    const out = [];
    for (const d of on ? devices : []) {
      const isLow = d.percent != null ? d.percent <= low : d.level === 'low';
      if (isLow && !d.charging && !fired.has(d.key)) { fired.add(d.key); out.push(d); }
      if (d.charging || (d.percent != null ? d.percent > low + 5 : d.level !== 'low')) fired.delete(d.key);
    }
    return out;
  };
}

// Ikona przy zegarze: liczba procent na kolorowym tle (32 x 32, BGRA)
const DIGITS = { 0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'], 6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'] };
function badge(d) {
  const S = 32, buf = Buffer.alloc(S * S * 4);
  const p = d.percent != null ? d.percent : { low: 10, medium: 50, high: 80, full: 100 }[d.level];
  const [r, g, b] = p <= 20 ? [198, 40, 40] : p <= 45 ? [176, 96, 0] : [0, 121, 107];
  const put = (x, y, c) => { const i = (y * S + x) * 4; buf[i] = c[2]; buf[i + 1] = c[1]; buf[i + 2] = c[0]; buf[i + 3] = 255; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const cx = Math.max(6 - x, x - 25, 0), cy = Math.max(6 - y, y - 25, 0);
    if (cx * cx + cy * cy <= 36) put(x, y, [r, g, b]);
  }
  const text = String(p), k = text.length > 2 ? 3 : 4, gap = text.length > 2 ? 1 : 4;
  const w = text.length * 3 * k + (text.length - 1) * gap;
  let x0 = (S - w) >> 1; const y0 = (S - 5 * k) >> 1;
  for (const ch of text) {
    DIGITS[ch].forEach((row, y) => [...row].forEach((v, x) => { if (v === '1') for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) put(x0 + x * k + i, y0 + y * k + j, [255, 255, 255]); }));
    x0 += 3 * k + gap;
  }
  return { size: S, buffer: buf };
}

module.exports = { getDevices, stopDevices, normalizeWindows, readLinux, createDeviceAlerts, badge, SCRIPT };
