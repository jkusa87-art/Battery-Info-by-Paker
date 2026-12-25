'use strict';
// Rozmowa z PakerDevices.exe (Windows): jedna linia pytania, jedna linia JSON odpowiedzi.
// Program działa stale, bo pamięta urządzenia między odczytami; po błędzie uruchamia się przy następnym pytaniu.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const FILE = 'PakerDevices.exe';
function find() {
  const places = [process.resourcesPath && path.join(process.resourcesPath, 'devices', FILE), path.join(__dirname, '..', 'devices', FILE)];
  return places.find((p) => p && fs.existsSync(p)) || null;
}

function createHelper(command = find(), args = [], timeout = 90000) {
  let child = null, buf = '', wait = null;
  const finish = (err, data) => {
    if (!wait) return;
    const w = wait; wait = null; clearTimeout(w.timer);
    if (err) w.reject(err); else w.resolve(data);
  };
  const stop = () => { const c = child; child = null; buf = ''; if (c) { try { c.stdin.end(); } catch { /* już zamknięty */ } c.kill(); } };
  function start() {
    const c = child = spawn(command, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    buf = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (s) => {
      if (c !== child) return;
      buf += s;
      if (buf.length > 4e6) { stop(); return finish(new Error('helper: too much data')); }
      const i = buf.indexOf('\n');
      if (i < 0) return;
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { finish(null, JSON.parse(line)); } catch (e) { finish(e); }
    });
    const gone = (e) => { if (c === child) { child = null; finish(e instanceof Error ? e : new Error('helper: closed')); } };
    c.on('error', gone); c.on('exit', gone); c.stdin.on('error', gone);
  }
  return {
    available: !!command,
    stop,
    read: () => new Promise((resolve, reject) => {
      if (!command) return reject(new Error('helper: missing'));
      if (wait) return reject(new Error('helper: busy'));
      wait = { resolve, reject, timer: setTimeout(() => { stop(); finish(new Error('helper: timeout')); }, timeout) };
      if (!child) start();
      if (child) child.stdin.write('\n');
    })
  };
}

const KIND = { mouse: 'mouse', touchpad: 'mouse', keyboard: 'keyboard', headset: 'headphones', gamepad: 'pad' };
const LEVEL = { critical: 'low', empty: 'low', low: 'low', medium: 'medium', good: 'high', high: 'high', full: 'full' };
function normalize(raw) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || !x.key || !x.connected) continue;
    const percent = Number.isInteger(x.percent) && x.percent >= 0 && x.percent <= 100 ? x.percent : null;
    const level = percent == null ? LEVEL[String(x.level || '').toLowerCase()] || null : null;
    if (percent == null && !level) continue;
    out.push({ key: String(x.key), name: String(x.name || '').trim() || 'USB', kind: KIND[x.kind] || 'other', percent, level, charging: !!x.charging });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { createHelper, normalize };
