#!/usr/bin/env node
// Логика автономной страницы. Браузерные проверки запускаются отдельно.
'use strict';
const { execFileSync } = require('child_process');
const path = require('path');

for (const file of ['run-rules316.js', 'run-humans316.js', 'run-treasures316.js', 'run-dragons316.js', 'run-bestiary316.js', 'run-fae316.js', 'run-lairs316.js', 'run-encounters316.js', 'run-foundation316.js', '../core.js', '../audit-xviii.js']) {
  console.log('\n=== ' + file + ' ===');
  execFileSync(process.execPath, [path.join(__dirname, file)], { stdio: 'inherit' });
}
console.log('\nПроверки логики прошли. Для интерфейса запустите node tests/ui.js.');
