'use strict';
// Odczyt danych baterii w Windows przez WMI (PowerShell), tak jak robi to BatteryInfoView / BatteryInfo.
const { execFile } = require('child_process');
const path = require('path');
const { wrap, clean } = require('./stary-ps'); // PowerShell 2.0 w Windows 7

const SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$o = [ordered]@{}
$errors = @()
function Read-Class($ns, $class) {
    try { Get-CimInstance -Namespace $ns -ClassName $class -ErrorAction Stop }
    catch { $script:errors += $class }
}
$o.win32 = @(Read-Class 'root/cimv2' 'Win32_Battery' | Select-Object Name,DeviceID,EstimatedChargeRemaining,EstimatedRunTime,BatteryStatus,Chemistry,DesignVoltage)
$o.status = @(Read-Class 'root/wmi' 'BatteryStatus' | Select-Object InstanceName,Voltage,ChargeRate,DischargeRate,RemainingCapacity,PowerOnline,Charging,Discharging,Critical)
$o.full = @(Read-Class 'root/wmi' 'BatteryFullChargedCapacity' | Select-Object InstanceName,FullChargedCapacity)
$o.static = @(Read-Class 'root/wmi' 'BatteryStaticData' | Select-Object InstanceName,Capabilities,DesignedCapacity,ManufactureName,DeviceName,SerialNumber,Chemistry,UniqueID,CriticalBias,DefaultAlert1,DefaultAlert2,@{n='ManufactureDate';e={ if ($_.ManufactureDate -is [datetime]) { $_.ManufactureDate.ToString('yyyy-MM-dd') } elseif ($_.ManufactureDate) { [string]$_.ManufactureDate } else { $null } }})
$o.cycle = @(Read-Class 'root/wmi' 'BatteryCycleCount' | Select-Object InstanceName,CycleCount)
$cs = Read-Class 'root/cimv2' 'Win32_ComputerSystem'
$os = Read-Class 'root/cimv2' 'Win32_OperatingSystem'
$o.system = [ordered]@{ Manufacturer = $cs.Manufacturer; Model = $cs.Model; Os = $os.Caption; Build = $os.BuildNumber }
$o.errors = @($errors)
$o | ConvertTo-Json -Depth 4 -Compress
`;

// Dane stałe wprost ze sterownika baterii (IOCTL), tak jak BatteryInfoView.
// Na części laptopów klasa WMI BatteryStaticData nic nie zwraca.
const IOCTL_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$code = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class PakerBattery {
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
  static extern int CM_Get_Device_Interface_List_SizeW(out int len, ref Guid g, string id, int flags);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
  static extern int CM_Get_Device_Interface_ListW(ref Guid g, string id, char[] buf, int len, int flags);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] inBuf, int inLen, byte[] outBuf, int outLen, out int ret, IntPtr ov);

  static byte[] Query(SafeFileHandle h, uint tag, int level, out int n) {
    byte[] q = new byte[12];
    BitConverter.GetBytes(tag).CopyTo(q, 0);
    BitConverter.GetBytes(level).CopyTo(q, 4);
    byte[] o = new byte[512];
    if (!DeviceIoControl(h, 0x294044, q, q.Length, o, o.Length, out n, IntPtr.Zero)) { n = 0; return null; }
    return o;
  }
  static string Text(SafeFileHandle h, uint tag, int level) {
    int n; byte[] o = Query(h, tag, level, out n);
    return o == null ? null : Encoding.Unicode.GetString(o, 0, n).TrimEnd('\0').Trim();
  }

  public static List<Dictionary<string, object>> Read() {
    List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
    Guid g = new Guid("72631e54-78a4-11d0-bcf7-00aa00b7b32a");
    int len;
    if (CM_Get_Device_Interface_List_SizeW(out len, ref g, null, 0) != 0 || len < 2) return list;
    char[] buf = new char[len];
    if (CM_Get_Device_Interface_ListW(ref g, null, buf, len, 0) != 0) return list;
    foreach (string path in new string(buf).Split(new char[] { '\0' }, StringSplitOptions.RemoveEmptyEntries)) {
      using (SafeFileHandle h = CreateFileW(path, 0xC0000000, 3, IntPtr.Zero, 3, 0x80, IntPtr.Zero)) {
        if (h.IsInvalid) continue;
        byte[] t = new byte[4]; int n;
        if (!DeviceIoControl(h, 0x294040, new byte[4], 4, t, 4, out n, IntPtr.Zero)) continue;
        uint tag = BitConverter.ToUInt32(t, 0);
        if (tag == 0) continue;
        Dictionary<string, object> d = new Dictionary<string, object>();
        d["DevicePath"] = path;
        byte[] i = Query(h, tag, 0, out n);
        if (i != null && n >= 36) {
          d["Capabilities"] = BitConverter.ToUInt32(i, 0);
          d["Chemistry"] = Encoding.ASCII.GetString(i, 8, 4).TrimEnd('\0').Trim();
          d["DesignedCapacity"] = BitConverter.ToUInt32(i, 12);
          d["FullChargedCapacity"] = BitConverter.ToUInt32(i, 16);
          d["DefaultAlert1"] = BitConverter.ToUInt32(i, 20);
          d["DefaultAlert2"] = BitConverter.ToUInt32(i, 24);
          d["CriticalBias"] = BitConverter.ToUInt32(i, 28);
          d["CycleCount"] = BitConverter.ToUInt32(i, 32);
        }
        // Temperature is dynamic; never cache it as static device information.
        byte[] m = Query(h, tag, 5, out n);
        if (m != null && n >= 4) d["ManufactureDate"] = String.Format("{0:D4}-{1:D2}-{2:D2}", BitConverter.ToUInt16(m, 2), m[1], m[0]);
        d["DeviceName"] = Text(h, tag, 4);
        d["ManufactureName"] = Text(h, tag, 6);
        d["SerialNumber"] = Text(h, tag, 8);
        list.Add(d);
      }
    }
    return list;
  }
}
'@
Add-Type -TypeDefinition $code
ConvertTo-Json -InputObject @([PakerBattery]::Read().ToArray()) -Depth 3 -Compress
`;

const encode = (s) => Buffer.from(s, 'utf16le').toString('base64');

function run(script, timeout = 15000) {
  return new Promise((resolve, reject) => {
    execFile(
      path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(wrap(script))],
      { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        try {
          resolve(JSON.parse(clean(stdout)));
        } catch (e) {
          reject(new Error('WMI: ' + e.message));
        }
      }
    );
  });
}

// Kompilacja Add-Type kosztuje, więc dane stałe czytamy rzadko (co 10 minut, po błędzie co minutę).
let cache = { at: 0, data: [] };
async function readStatic() {
  const ttl = cache.data.length ? 600000 : 60000;
  if (Date.now() - cache.at < ttl) return cache.data;
  let data = [];
  try { data = [].concat(await run(IOCTL_SCRIPT)); } catch { /* zostaje samo WMI */ }
  cache = { at: Date.now(), data };
  return data;
}

async function readWindowsRaw() {
  const [raw, ioctl] = await Promise.all([run(SCRIPT), readStatic()]);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.win32) || !Array.isArray(raw.status)) throw new Error('WMI: invalid response');
  // No battery only if at least Win32 successfully confirmed there is none.
  if (!raw.win32.length && !raw.status.length && (raw.errors || []).includes('Win32_Battery')) throw new Error('WMI: battery status unavailable');
  raw.ioctl = ioctl;
  return raw;
}

module.exports = { run, readWindowsRaw, SCRIPT, IOCTL_SCRIPT };
