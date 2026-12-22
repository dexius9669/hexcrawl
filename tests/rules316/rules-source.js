'use strict';
// Единый загрузчик ядра правил и скрипт-блоков из DaD_Hexcrawl.html.
// Этап 1 плана рефакторинга (REFACTOR_PLAN.md): общий источник для
// tests/core.js, tests/audit-xviii.js и раннеров tests/rules316/run-*.js.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML_PATH = path.join(ROOT, 'DaD_Hexcrawl.html');

let htmlCache = null;

function readHtml() {
  if (htmlCache === null) htmlCache = fs.readFileSync(HTML_PATH, 'utf8');
  return htmlCache;
}

function extractBlock(id) {
  const match = readHtml().match(new RegExp('<script id="' + id + '">([\\s\\S]*?)<\\/script>'));
  if (!match) throw new Error('В DaD_Hexcrawl.html нет блока <script id="' + id + '">');
  return match[1];
}

function loadRulesEngine() {
  // Ведущая перенос-строка и точка с запятой: хвостовой // -комментарий
  // в конце блока не проглотит return.
  return new Function(extractBlock('psiu316-rules') + '\n;return PSIU316')();
}

function checkScriptSyntax(html) {
  for (const block of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(block[1]);
}

module.exports = { readHtml, extractBlock, loadRulesEngine, checkScriptSyntax };