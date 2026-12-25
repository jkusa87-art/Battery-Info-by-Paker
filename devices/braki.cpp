// Zastępuje części BatteryHub, których tu nie ma: historię, ustawienia okna i (gdy brak nagłówka) Bluetooth LE GameSir.
#include <windows.h>
#include <set>
#include <string>
#include "device_prefs.h"
#include "drivers/drivers.h"
namespace battery_history {
const std::set<std::wstring>& KeysAtStartup() { static const std::set<std::wstring> none; return none; }
}
namespace device_prefs {
bool G435ReadDuringAudio() { return false; }
}
#ifdef PAKER_NO_BTHLE
void PollGameSirBle(PollContext&) {}
void GameSirG8OnAdvert(unsigned long long) {}
#endif
