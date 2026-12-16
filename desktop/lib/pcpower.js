'use strict';
// Komputer bez baterii: pobór mocy procesora i karty graficznej.
// To nie jest pobór z gniazdka – płyty głównej, dysków i strat zasilacza nie da się odczytać programowo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

// Windows: liczniki „Energy Meter” (RAPL), dostępne bez uprawnień administratora, moc w mW
const ENERGY_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$r = @(Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_EnergyMeter)
if (-not $r.Count) { $r = @(Get-CimInstance -ClassName Win32_PerfRawData_Counters_EnergyMeter) }
ConvertTo-Json -InputObject @($r | Select-Object Name,Power) -Compress
`;

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { windowsHide: true, timeout: 10000 }, (err, stdout) => resolve(err ? '' : String(stdout)));
});

// Tylko całe procesory (…_PKG); PP0, PP1 to ich części, więc nie sumujemy ich drugi raz
function parseEnergyMeter(json) {
  let list;
  try { list = [].concat(JSON.parse(String(json).trim())); } catch { return null; }
  const pkg = list.filter((e) => e && /_PKG$/i.test(e.Name) && e.Power > 0);
  return pkg.length ? pkg.reduce((a, e) => a + e.Power, 0) / 1000 : null;
}

// Wiersze „nazwa, waty” z nvidia-smi
function parseNvidia(csv) {
  let watts = null;
  const names = [];
  for (const line of String(csv).split('\n')) {
    const i = line.lastIndexOf(',');
    const w = i > 0 ? parseFloat(line.slice(i + 1)) : NaN;
    if (!isFinite(w)) continue;
    watts = (watts || 0) + w;
    names.push(line.slice(0, i).trim());
  }
  return { watts, name: names.join(' + ') || null };
}

const readText = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch { return null; } };
const list = (d) => { try { return fs.readdirSync(d); } catch { return []; } };

// Linux: liczniki energii RAPL (µJ). Na wielu systemach czytelne tylko dla roota – wtedy zostaje szacunek.
function readRapl(base = '/sys/class/powercap') {
  const out = {};
  for (const d of list(base)) {
    if (!/^intel-rapl:\d+$/.test(d) || !/^package/.test(readText(path.join(base, d, 'name')) || '')) continue;
    const uj = parseFloat(readText(path.join(base, d, 'energy_uj')));
    if (isFinite(uj)) out[d] = uj;
  }
  return out;
}

// Linux: karty AMD (i inne z czujnikiem mocy w hwmon), µW
function readDrmPower(base = '/sys/class/drm') {
  let watts = null;
  for (const card of list(base)) {
    if (!/^card\d+$/.test(card)) continue;
    const dir = path.join(base, card, 'device', 'hwmon');
    for (const h of list(dir)) {
      const uw = parseFloat(readText(path.join(dir, h, 'power1_average')) || readText(path.join(dir, h, 'power1_input')));
      if (isFinite(uw)) { watts = (watts || 0) + uw / 1e6; break; }
    }
  }
  return watts;
}

function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    for (const v of Object.values(c.times)) total += v;
    idle += c.times.idle;
  }
  return { idle, total };
}

// Bez czujnika: od 15% (bezczynność) do 100% ustawionej mocy procesora, proporcjonalnie do obciążenia
const estimateCpuW = (loadPct, maxW) => maxW * (0.15 + 0.85 * Math.max(0, Math.min(100, loadPct)) / 100);

// Laptop: ekran, dysk i płyta to „reszta”. Na baterii znamy pobór całości, więc resztę da się
// z niego wyliczyć i użyć potem na zasilaczu (średnia krocząca).
function learnRest(prev, batteryW, chipsW) {
  if (!(batteryW > 0) || !(chipsW >= 0)) return prev;
  const r = Math.max(1, Math.min(60, batteryW - chipsW));
  return prev == null ? r : prev * 0.9 + r * 0.1;
}

function createPcMeter() {
  let prevCpu = cpuTimes(), prevRapl = null, prevAt = null;
  let nvidia = true, nvidiaMisses = 0, sensorMisses = 0;

  async function read(cpuMaxW, extraW = 0, now = Date.now()) {
    const cur = cpuTimes();
    const total = cur.total - prevCpu.total;
    const loadPct = total > 0 ? Math.round(100 * (1 - (cur.idle - prevCpu.idle) / total)) : 0;
    prevCpu = cur;

    let cpuW = null, gpuW = null, gpuName = null;
    const gpuJob = nvidia ? run('nvidia-smi', ['--query-gpu=name,power.draw', '--format=csv,noheader,nounits']) : Promise.resolve('');

    // po 3 nieudanych próbach nie uruchamiamy już co chwilę PowerShella
    if (process.platform === 'win32' && sensorMisses < 3) {
      const enc = Buffer.from(ENERGY_SCRIPT, 'utf16le').toString('base64');
      cpuW = parseEnergyMeter(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc]));
      sensorMisses = cpuW == null ? sensorMisses + 1 : 0;
    } else if (process.platform === 'linux') {
      const rapl = readRapl();
      if (prevRapl && now > prevAt) {
        let uj = null;
        for (const k of Object.keys(rapl)) if (rapl[k] >= prevRapl[k]) uj = (uj || 0) + rapl[k] - prevRapl[k];
        if (uj) cpuW = uj / 1000 / (now - prevAt);
      }
      prevRapl = rapl;
    }

    const nv = parseNvidia(await gpuJob);
    if (nv.watts != null) { gpuW = nv.watts; gpuName = nv.name; nvidiaMisses = 0; }
    else if (++nvidiaMisses >= 3) nvidia = false; // brak karty NVIDIA albo jej czujnika
    if (gpuW == null && process.platform === 'linux') gpuW = readDrmPower();

    const estimated = cpuW == null;
    if (estimated) cpuW = estimateCpuW(loadPct, cpuMaxW);
    const totalW = cpuW + (gpuW || 0) + (extraW || 0);
    prevAt = now;

    return { totalW, cpuW, gpuW, gpuName, loadPct, estimated };
  }

  return { read };
}

module.exports = { createPcMeter, learnRest, parseEnergyMeter, parseNvidia, readRapl, readDrmPower, estimateCpuW, ENERGY_SCRIPT };
