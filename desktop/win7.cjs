/* Osobne wydanie 32-bitowe dla starszych Windows: Electron 22 to ostatni, który działa na Windows 7 i 8.1.
   Bez PakerDevices.exe (czytnik myszy i słuchawek wymaga Windows 8 lub nowszego).
   Użycie: electron-builder --win dir --ia32 -c win7.cjs */
const b = require('./package.json').build;
module.exports = Object.assign({}, b, { electronVersion: '22.3.27', directories: { output: 'dist-win7' }, extraResources: [] });
