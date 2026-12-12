#!/usr/bin/env node
// Все нормативные тесты 3.3.16: фундамент II.1, люди II.2, сокровища II.3a и вирмы II.3b.
'use strict';
const { execFileSync } = require('child_process');
const path = require('path');

for (const file of ['run-rules316.js', 'run-humans316.js', 'run-treasures316.js', 'run-dragons316.js', 'run-bestiary316.js', 'run-fae316.js']) {
  console.log('\n=== ' + file + ' ===');
  execFileSync(process.execPath, [path.join(__dirname, file)], { stdio: 'inherit' });
}
console.log('\nВсе нормативные тесты 3.3.16 пройдены.');
