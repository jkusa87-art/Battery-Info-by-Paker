'use strict';
// Odczyt danych baterii w Windows przez WMI (PowerShell), tak jak robi to BatteryInfoView / BatteryInfo.
const { execFile } = require('child_process');

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$o = [ordered]@{}
$o.win32 = @(Get-CimInstance -ClassName Win32_Battery | Select-Object Name,DeviceID,EstimatedChargeRemaining,EstimatedRunTime,BatteryStatus,Chemistry,DesignVoltage)
$o.status = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryStatus | Select-Object Voltage,ChargeRate,DischargeRate,RemainingCapacity,PowerOnline,Charging,Discharging,Critical)
$o.full = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryFullChargedCapacity | Select-Object FullChargedCapacity)
$o.static = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryStaticData | Select-Object DesignedCapacity,ManufactureName,DeviceName,SerialNumber,Chemistry,UniqueID,CriticalBias,DefaultAlert1,DefaultAlert2,@{n='ManufactureDate';e={ if ($_.ManufactureDate -is [datetime]) { $_.ManufactureDate.ToString('yyyy-MM-dd') } elseif ($_.ManufactureDate) { [string]$_.ManufactureDate } else { $null } }})
$o.cycle = @(Get-CimInstance -Namespace root\\wmi -ClassName BatteryCycleCount | Select-Object CycleCount)
$cs = Get-CimInstance -ClassName Win32_ComputerSystem
$o.system = [ordered]@{ Manufacturer = $cs.Manufacturer; Model = $cs.Model }
$o | ConvertTo-Json -Depth 4 -Compress
`;

const ENCODED = Buffer.from(SCRIPT, 'utf16le').toString('base64');

function readWindowsRaw() {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ENCODED],
      { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err && !stdout) return reject(err);
        try {
          resolve(JSON.parse(String(stdout).trim()));
        } catch (e) {
          reject(new Error('Nie udało się odczytać danych WMI: ' + e.message));
        }
      }
    );
  });
}

module.exports = { readWindowsRaw, SCRIPT };
