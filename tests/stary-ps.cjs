/* Skrypty PowerShella na starszych Windows: zamienniki dają to samo co prawdziwe polecenia, a skrypty działają w PowerShellu 2.0
   (ten ma Windows 7). Użycie: node tests/stary-ps.cjs [v2] */
const assert = require('assert'), path = require('path'), { spawnSync } = require('child_process');
const S = require('../desktop/lib/stary-ps.js'), V2 = process.argv.includes('v2');
const exe = path.join(process.env.SystemRoot, process.arch === 'ia32' ? 'System32' : 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe'); // 32 bity jak w programie
function run(script, v2) {
  const enc = Buffer.from(script, 'utf16le').toString('base64'); assert(enc.length < 32000, 'skrypt za długi dla wiersza poleceń: ' + enc.length);
  const r = spawnSync(exe, [...(v2 ? ['-Version', '2'] : []), '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr || r.stdout); return r.stdout.trim();
}
const both = (script, o) => [run(script), run(S.force(script, { ...o, version: 99 })), ...(V2 ? [run(S.force(script, o), true)] : [])];
const sample = String.raw`[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$n = $null; $o = [ordered]@{ a = 'zażółć "x" \ й' + [char]10; b = 1; c = 2.5; d = $true; e = $n; f = @(); g = @(1); h = @('x', @{ y = [uint32]7 }); i = [byte[]](1, 2); j = @(New-Object PSObject -Property @{ z = 'q' }) }
ConvertTo-Json -InputObject $o -Depth 5 -Compress`;
if (V2) assert.equal(run('$PSVersionTable.PSVersion.Major', true), '2');
{ const [a, ...rest] = both(sample).map((x) => JSON.parse(S.clean(x))); assert.equal(a.h[1].y, 7); for (const b of rest) assert.deepEqual(b, a); }
module.exports = { both, run, V2 };
if (require.main === module) {
  const P = require('../desktop/lib/powershell.js');
  const [a, ...rest] = both(P.SCRIPT).map((x) => JSON.parse(S.clean(x))); console.log(JSON.stringify(a));
  for (const b of rest) { assert.deepEqual(b.system, a.system); assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort()); for (const k of ['win32', 'status', 'full', 'static', 'cycle', 'errors']) assert(Array.isArray(b[k]), k); assert.deepEqual(b.errors.sort(), a.errors.sort()); assert.equal(b.win32.length, a.win32.length); }
  for (const x of both(P.IOCTL_SCRIPT)) assert(Array.isArray(JSON.parse(S.clean(x))));
  for (const x of both(require('../desktop/lib/devices.js').SCRIPT)) { const r = JSON.parse(S.clean(x)); assert(Array.isArray(r.nodes) && Array.isArray(r.pads)); }
  console.log('PowerShell starszych Windows: OK' + (V2 ? ' (także 2.0)' : ''));
}
