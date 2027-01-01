'use strict';
// Rozmowa z PakerDevices.exe (Windows): jedna linia pytania, jedna linia JSON odpowiedzi.
// Program działa stale, żeby nie uruchamiać go co minutę; po błędzie uruchamia się przy następnym pytaniu.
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

module.exports = { createHelper };
