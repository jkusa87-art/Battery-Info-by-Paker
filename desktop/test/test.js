'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeWindows, readLinux } = require('../lib/battery');
const { SCRIPT } = require('../lib/powershell');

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

console.log('Wszystkie testy przeszły.');
