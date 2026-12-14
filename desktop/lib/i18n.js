'use strict';
// Wspólny plik tłumaczeń (komputer i Android): renderer/locales/i18n.json
const DICT = require('../renderer/locales/i18n.json');
const RTL = ['ar', 'fa'];

// 'zh_TW', 'zh-Hant', 'pt-BR' itd. -> kod z pliku tłumaczeń
function pickLang(wanted, system) {
  if (wanted && DICT[wanted]) return wanted;
  const s = String(system || '').replace('_', '-');
  if (/^zh-(TW|HK|MO|Hant)/i.test(s)) return 'zh-TW';
  const base = s.split('-')[0].toLowerCase();
  return DICT[base] ? base : 'en';
}

function translator(lang) {
  const d = DICT[lang] || DICT.en;
  return (key, ...args) => String(d[key] || DICT.en[key] || key).replace(/\{(\d)\}/g, (_, i) => args[+i]);
}

const languages = () => Object.keys(DICT).map((code) => ({ code, name: DICT[code].name }));

module.exports = { DICT, RTL, pickLang, translator, languages };
