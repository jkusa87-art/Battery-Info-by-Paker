# Czytnik baterii urządzeń / Device battery reader

`PakerDevices.exe` (`paker-devices.cpp`) czyta poziom baterii słuchawek, myszy, klawiatur i padów z tego, co udostępnia Windows: urządzenia Bluetooth, pady XInput i urządzenia USB, które opisują baterię według normy USB-IF HID Usage Tables. Na każdą linię z wejścia odpowiada jedną linią JSON; `--once` czyta raz. Nic nie zapisuje do urządzeń i nie łączy się z internetem.

`PakerDevices.exe` reads the battery level of headphones, mice, keyboards and gamepads from what Windows provides: Bluetooth devices, XInput gamepads and USB devices that describe their battery according to the USB-IF HID Usage Tables. It answers each input line with one line of JSON; `--once` reads once. It writes nothing to devices and makes no internet connections.
