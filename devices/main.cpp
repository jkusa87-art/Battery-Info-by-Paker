// Paker: czytnik baterii urządzeń bez okien. Na każdą linię z wejścia odpowiada jedną linią JSON.
#include <windows.h>
#include <algorithm>
#include <cstdio>
#include <string>
#include "devices.h"
#include "json_output.h"
int main(int argc, char** argv) {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    auto poll = [] {
        auto d = PollAllDevices();
        d.erase(std::remove_if(d.begin(), d.end(), [](const DeviceStatus& s) { return s.unsupported; }), d.end());
        const std::string t = DevicesToJson(d);
        fwrite(t.data(), 1, t.size(), stdout);
        fflush(stdout);
    };
    if (argc > 1 && std::string(argv[1]) == "--once") poll();
    else { char line[64]; while (fgets(line, sizeof line, stdin)) poll(); }
    ShutdownDevices();
    return 0;
}
