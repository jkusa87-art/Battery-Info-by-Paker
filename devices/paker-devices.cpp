// PakerDevices.exe: odczyt baterii urządzeń podłączonych do komputera, wyłącznie z tego, co udostępnia Windows.
//  1. Bluetooth: poziom i stan połączenia z właściwości węzła urządzenia (menedżer urządzeń).
//  2. Pady zgodne z XInput: XInputGetBatteryInformation.
//  3. Urządzenia USB HID, które same opisują baterię według tablic USB-IF „HID Usage Tables”:
//     strona 0x06 (Generic Device Controls), użycie 0x20 Battery Strength,
//     strona 0x85 (Battery System), użycia 0x64 i 0x65 (stan naładowania w %) oraz 0x44 (ładowanie).
// Niczego do urządzeń nie zapisuje. Każda linia wejścia = jedna linia JSON; „--once” czyta raz.
#include <windows.h>
#include <initguid.h>
#include <devpropdef.h>
#include <cfgmgr32.h>
extern "C" {
#include <hidsdi.h>
#include <hidpi.h>
}
#include <cstdio>
#include <iostream>
#include <map>
#include <string>
#include <vector>
using std::string; using std::vector; using std::wstring;

static const GUID STORAGE = {0xa45c254e, 0xdf1c, 0x4efd, {0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0}};
static const DEVPROPKEY K_DESC = {STORAGE, 2}, K_CLASS = {STORAGE, 9}, K_FRIENDLY = {STORAGE, 14};
static const DEVPROPKEY K_BOX = {{0x8c7ed206, 0x3f8a, 0x4827, {0xb3, 0xab, 0xae, 0x9e, 0x1f, 0xae, 0xfc, 0x6c}}, 2};
static const DEVPROPKEY K_INSTANCE = {{0x78c34fc8, 0x104a, 0x4aca, {0x9e, 0xa4, 0x52, 0x4d, 0x52, 0x99, 0x6e, 0x57}}, 256};
static const DEVPROPKEY K_BATTERY = {{0x104ea319, 0x6ee2, 0x4701, {0xbd, 0x47, 0x8d, 0xdb, 0xf4, 0x25, 0xbb, 0xe5}}, 2};
static const DEVPROPKEY K_CONNECTED = {{0x83da6326, 0x97a6, 0x4088, {0x94, 0x53, 0xa1, 0x92, 0x3f, 0x57, 0x3b, 0x29}}, 15};

// Tej funkcji nie ma w nagłówkach MinGW, więc bierzemy ją wprost z systemu.
typedef CONFIGRET(WINAPI *InterfaceProperty)(LPCWSTR, const DEVPROPKEY *, DEVPROPTYPE *, PBYTE, PULONG, ULONG);
static InterfaceProperty interfaceProperty() {
  static InterfaceProperty f = (InterfaceProperty)(void *)GetProcAddress(GetModuleHandleW(L"cfgmgr32.dll"), "CM_Get_Device_Interface_PropertyW");
  return f;
}

static string utf8(const wstring &w) {
  if (w.empty()) return "";
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  string s(n, 0);
  WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr);
  return s;
}
static string quote(const wstring &w) {
  string out = "\"";
  for (unsigned char c : utf8(w)) {
    if (c == '"' || c == '\\') { out += '\\'; out += (char)c; }
    else if (c < 32) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); out += b; }
    else out += (char)c;
  }
  return out + "\"";
}
static string number(int v) { return v < 0 ? "null" : std::to_string(v); }

// --- właściwości urządzeń ---
static bool prop(DEVINST d, const DEVPROPKEY &k, DEVPROPTYPE want, vector<BYTE> &data) {
  DEVPROPTYPE type = 0; ULONG size = 0;
  if (CM_Get_DevNode_PropertyW(d, &k, &type, nullptr, &size, 0) != CR_BUFFER_SMALL || type != want || !size) return false;
  data.assign(size, 0);
  return CM_Get_DevNode_PropertyW(d, &k, &type, data.data(), &size, 0) == CR_SUCCESS;
}
static wstring asText(const vector<BYTE> &b) {
  wstring s((const wchar_t *)b.data(), b.size() / sizeof(wchar_t));
  return s.substr(0, s.find(L'\0'));
}
static wstring text(DEVINST d, const DEVPROPKEY &k) {
  vector<BYTE> b;
  return prop(d, k, DEVPROP_TYPE_STRING, b) ? asText(b) : L"";
}
static wstring label(DEVINST d) { wstring n = text(d, K_FRIENDLY); return n.empty() ? text(d, K_DESC) : n; }
// Wspólny identyfikator wszystkich części jednego urządzenia
static wstring box(DEVINST d) {
  vector<BYTE> b;
  if (!prop(d, K_BOX, DEVPROP_TYPE_GUID, b) || b.size() < sizeof(GUID)) return L"";
  wchar_t s[40];
  return StringFromGUID2(*(const GUID *)b.data(), s, 40) ? s : L"";
}

static vector<wstring> split(const vector<wchar_t> &buf) {
  vector<wstring> out;
  for (const wchar_t *p = buf.data(), *end = p + buf.size(); p < end && *p; p += out.back().size() + 1) out.push_back(p);
  return out;
}

static string bluetooth() {
  string out;
  for (const wchar_t *bus : {L"BTHENUM", L"BTHLE", L"BTHLEDEVICE", L"BTHHFENUM", L"HID"}) {
    const ULONG flags = CM_GETIDLIST_FILTER_ENUMERATOR | 0x100 /* tylko obecne */;
    ULONG len = 0;
    if (CM_Get_Device_ID_List_SizeW(&len, bus, flags) != CR_SUCCESS || len < 2) continue;
    vector<wchar_t> buf(len + 1, 0);
    if (CM_Get_Device_ID_ListW(bus, buf.data(), len, flags) != CR_SUCCESS) continue;
    for (wstring id : split(buf)) {
      // Z HID tylko to, co przyszło przez Bluetooth (usługi 1124 i 1812)
      if (!wcscmp(bus, L"HID") && _wcsnicmp(id.c_str(), L"HID\\{00001124-", 14) && _wcsnicmp(id.c_str(), L"HID\\{00001812-", 14)) continue;
      DEVINST d = 0;
      if (CM_Locate_DevNodeW(&d, &id[0], CM_LOCATE_DEVNODE_NORMAL) != CR_SUCCESS) continue;
      vector<BYTE> b;
      string bat = prop(d, K_BATTERY, DEVPROP_TYPE_BYTE, b) ? std::to_string(b[0]) : "null";
      string con = prop(d, K_CONNECTED, DEVPROP_TYPE_BOOLEAN, b) ? (b[0] ? "true" : "false") : "null";
      out += (out.empty() ? "" : ",") + ("{\"id\":" + quote(id)) + ",\"name\":" + quote(label(d)) + ",\"cls\":" + quote(text(d, K_CLASS)) +
             ",\"box\":" + quote(box(d)) + ",\"bat\":" + bat + ",\"con\":" + con + "}";
    }
  }
  return out;
}

static string pads() {
  struct Battery { BYTE type, level; };
  typedef DWORD(WINAPI * Ask)(DWORD, BYTE, Battery *);
  static Ask ask = [] {
    HMODULE m = LoadLibraryExW(L"xinput1_4.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    return m ? (Ask)(void *)GetProcAddress(m, "XInputGetBatteryInformation") : nullptr;
  }();
  string out;
  for (DWORD i = 0; ask && i < 4; i++) {
    Battery b = {};
    if (ask(i, 0, &b) != ERROR_SUCCESS) continue;
    out += (out.empty() ? "" : ",") + ("{\"n\":" + std::to_string(i + 1)) + ",\"type\":" + std::to_string(b.type) + ",\"level\":" + std::to_string(b.level) + "}";
  }
  return out;
}

// --- HID z baterią opisaną według normy ---
struct Field { HIDP_REPORT_TYPE kind; USAGE page, usage; USHORT link; BYTE report; LONG lo, hi; };
struct Hid { wstring path, id, name, box; USAGE page = 0, usage = 0; HIDP_CAPS caps = {}; vector<Field> level, charging; };

static HANDLE openHid(const wstring &path) { // bez prawa odczytu i zapisu: tak Windows pozwala otworzyć także mysz i klawiaturę
  return CreateFileW(path.c_str(), 0, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
}
static bool covers(bool range, USAGE lo, USAGE hi, USAGE want) { return range ? want >= lo && want <= hi : lo == want; }

static void findFields(Hid &h, PHIDP_PREPARSED_DATA pp) {
  for (HIDP_REPORT_TYPE kind : {HidP_Input, HidP_Feature}) {
    USHORT n = kind == HidP_Input ? h.caps.NumberInputValueCaps : h.caps.NumberFeatureValueCaps;
    vector<HIDP_VALUE_CAPS> v(n);
    if (n && HidP_GetValueCaps(kind, v.data(), &n, pp) == HIDP_STATUS_SUCCESS)
      for (USHORT i = 0; i < n; i++)
        for (auto want : {std::pair<USAGE, USAGE>{0x06, 0x20}, {0x85, 0x64}, {0x85, 0x65}}) {
          const auto &c = v[i];
          if (c.UsagePage != want.first || !covers(c.IsRange, c.Range.UsageMin, c.Range.UsageMax, want.second)) continue;
          LONG lo = c.LogicalMin, hi = c.LogicalMax;
          if (hi <= lo) { lo = 0; hi = c.BitSize < 31 ? (1L << c.BitSize) - 1 : 100; } // błędny opis, np. 255 zapisane jako -1
          h.level.push_back({kind, want.first, want.second, c.LinkCollection, c.ReportID, lo, hi});
        }
    n = kind == HidP_Input ? h.caps.NumberInputButtonCaps : h.caps.NumberFeatureButtonCaps;
    vector<HIDP_BUTTON_CAPS> b(n);
    if (n && HidP_GetButtonCaps(kind, b.data(), &n, pp) == HIDP_STATUS_SUCCESS)
      for (USHORT i = 0; i < n; i++)
        if (b[i].UsagePage == 0x85 && covers(b[i].IsRange, b[i].Range.UsageMin, b[i].Range.UsageMax, 0x44))
          h.charging.push_back({kind, 0x85, 0x44, b[i].LinkCollection, b[i].ReportID, 0, 1});
  }
}

static Hid describe(const wstring &path) {
  Hid h; h.path = path;
  DEVPROPTYPE type = 0; ULONG size = 0;
  auto ask = interfaceProperty();
  if (ask && ask(path.c_str(), &K_INSTANCE, &type, nullptr, &size, 0) == CR_BUFFER_SMALL && type == DEVPROP_TYPE_STRING) {
    vector<BYTE> b(size);
    if (ask(path.c_str(), &K_INSTANCE, &type, b.data(), &size, 0) == CR_SUCCESS) h.id = asText(b);
  }
  DEVINST d = 0;
  if (!h.id.empty() && CM_Locate_DevNodeW(&d, &h.id[0], CM_LOCATE_DEVNODE_NORMAL) == CR_SUCCESS) { h.box = box(d); h.name = label(d); }
  HANDLE f = openHid(path);
  if (f == INVALID_HANDLE_VALUE) return h;
  PHIDP_PREPARSED_DATA pp = nullptr;
  if (HidD_GetPreparsedData(f, &pp)) {
    if (HidP_GetCaps(pp, &h.caps) == HIDP_STATUS_SUCCESS) {
      h.page = h.caps.UsagePage; h.usage = h.caps.Usage;
      if (h.page != 0x84) findFields(h, pp); // 0x84 to zasilacz awaryjny; jego baterię Windows pokazuje jako baterię komputera
      if (!h.level.empty()) {
        wchar_t s[127] = {};
        if (HidD_GetProductString(f, s, sizeof s - sizeof(wchar_t)) && s[0]) h.name = s;
      }
    }
    HidD_FreePreparsedData(pp);
  }
  CloseHandle(f);
  return h;
}

static bool fetch(HANDLE f, const Hid &h, const Field &x, vector<BYTE> &r) {
  r.assign(x.kind == HidP_Input ? h.caps.InputReportByteLength : h.caps.FeatureReportByteLength, 0);
  if (r.empty()) return false;
  r[0] = x.report;
  return x.kind == HidP_Input ? HidD_GetInputReport(f, r.data(), (ULONG)r.size()) : HidD_GetFeature(f, r.data(), (ULONG)r.size());
}

static void measure(const Hid &h, int &percent, int &charging) {
  percent = charging = -1;
  HANDLE f = openHid(h.path);
  if (f == INVALID_HANDLE_VALUE) return;
  PHIDP_PREPARSED_DATA pp = nullptr;
  if (HidD_GetPreparsedData(f, &pp)) {
    vector<BYTE> r;
    for (const Field &x : h.level) {
      ULONG v = 0;
      if (!fetch(f, h, x, r) || HidP_GetUsageValue(x.kind, x.page, x.link, x.usage, &v, pp, (PCHAR)r.data(), (ULONG)r.size()) != HIDP_STATUS_SUCCESS) continue;
      // strona 0x85 podaje gotowe procenty, 0x06 wartość w skali z opisu; zero oznacza u wielu urządzeń „jeszcze nie wiem”
      long p = x.page == 0x85 ? (long)v : (long)(((double)v - x.lo) * 100 / (x.hi - x.lo) + 0.5);
      if (p < 1 || p > 100) continue;
      percent = (int)p;
      break;
    }
    for (const Field &x : h.charging) {
      USAGE on[32]; ULONG n = 32;
      if (!fetch(f, h, x, r) || HidP_GetUsages(x.kind, x.page, x.link, on, &n, pp, (PCHAR)r.data(), (ULONG)r.size()) != HIDP_STATUS_SUCCESS) continue;
      charging = 0;
      for (ULONG i = 0; i < n; i++) if (on[i] == x.usage) charging = 1;
      break;
    }
    HidD_FreePreparsedData(pp);
  }
  CloseHandle(f);
}

static string hids() {
  static std::map<wstring, Hid> known; // opis urządzenia się nie zmienia, więc czytamy go raz
  GUID g; HidD_GetHidGuid(&g);
  ULONG len = 0;
  if (CM_Get_Device_Interface_List_SizeW(&len, &g, nullptr, CM_GET_DEVICE_INTERFACE_LIST_PRESENT) != CR_SUCCESS || len < 2) { known.clear(); return ""; }
  vector<wchar_t> buf(len + 1, 0);
  if (CM_Get_Device_Interface_ListW(&g, nullptr, buf.data(), len, CM_GET_DEVICE_INTERFACE_LIST_PRESENT) != CR_SUCCESS) return "";
  std::map<wstring, Hid> now;
  string out;
  for (const wstring &path : split(buf)) {
    auto it = known.find(path);
    const Hid &h = now[path] = it == known.end() ? describe(path) : it->second;
    int percent = -1, charging = -1;
    if (!h.level.empty()) measure(h, percent, charging);
    out += (out.empty() ? "" : ",") + ("{\"id\":" + quote(h.id)) + ",\"name\":" + quote(h.name) + ",\"box\":" + quote(h.box) +
           ",\"page\":" + std::to_string(h.page) + ",\"usage\":" + std::to_string(h.usage) +
           ",\"percent\":" + number(percent) + ",\"charging\":" + (charging < 0 ? "null" : charging ? "true" : "false") + "}";
  }
  known.swap(now);
  return out;
}

int main(int argc, char **argv) {
  auto answer = [] { std::cout << "{\"nodes\":[" << bluetooth() << "],\"pads\":[" << pads() << "],\"hids\":[" << hids() << "]}" << std::endl; };
  if (argc > 1 && string(argv[1]) == "--once") { answer(); return 0; }
  for (string line; std::getline(std::cin, line);) answer();
  return 0;
}
