'use strict';
// Kiedy włączono komputer. W Windows z „szybkim uruchamianiem” licznik czasu pracy nie zeruje się
// po wyłączeniu, dlatego czytamy zdarzenie startu jądra z dziennika systemowego.
const os = require('os');
const { execFile } = require('child_process');

const SCRIPT = `
$e = Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Boot'; Id = 27 } -MaxEvents 1 -ErrorAction SilentlyContinue
if ($e) { [DateTimeOffset]::new($e.TimeCreated).ToUnixTimeMilliseconds() }
`;

function bootTime() {
  const fallback = Date.now() - os.uptime() * 1000;
  if (process.platform !== 'win32') return Promise.resolve(fallback);
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
      { windowsHide: true, timeout: 20000 }, (err, stdout) => {
        const t = err ? NaN : Number(String(stdout).trim());
        resolve(t > 0 ? t : fallback);
      });
  });
}

module.exports = { bootTime, SCRIPT };
