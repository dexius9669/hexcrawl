#!/usr/bin/env node
// Логика автономной страницы. Браузерные проверки запускаются отдельно.
'use strict';
const { execFileSync } = require('child_process');
const path = require('path');

const FILES = ['run-rules316.js', 'run-humans316.js', 'run-treasures316.js', 'run-dragons316.js', 'run-bestiary316.js', 'run-fae316.js', 'run-lairs316.js', 'run-encounters316.js', 'run-foundation316.js', '../core.js', '../audit-xviii.js'];

let totalPassed = 0, totalFailed = 0;
const broken = [];

function run(name) {
  let out = '', code = 0;
  try {
    out = execFileSync(process.execPath, [path.join(__dirname, name)], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  } catch (err) {
    out = (err.stdout || '') + (err.stderr || '');
    code = typeof err.status === 'number' ? err.status : 1;
    broken.push(name);
  }
  const counts = [...out.matchAll(/(\d+) passed, (\d+) failed/g)];
  let passed = 0, failed = 0;
  for (const m of counts) { passed += Number(m[1]); failed += Number(m[2]); }
  totalPassed += passed;
  totalFailed += failed;
  console.log('\n=== ' + name + ' ===');
  process.stdout.write(out);
  console.log('--- ' + (code === 0 ? '✓' : '✗') + ' ' + name + ' (exit ' + code + ') ---');
}

for (const name of FILES) run(name);

if (broken.length || totalFailed > 0) {
  console.error('\nПровал: ' + (broken.length ? 'раннеры с ошибкой: ' + broken.join(', ') + ' · ' : '') + totalFailed + ' failed.');
  process.exit(1);
}
console.log('\nИтого: ' + totalPassed + ' passed, ' + totalFailed + ' failed. Проверки логики прошли. Для интерфейса запустите node tests/ui.js.');
