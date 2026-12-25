'use strict';
// Единый загрузчик ядра правил и скрипт-блоков страницы.
// Ядро правил вынесено в js/psiu316-rules.js (этап 1 SPLIT_PLAN.md);
// остальные блоки по-прежнему лежат в DaD_Hexcrawl.html.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML_PATH = path.join(ROOT, 'DaD_Hexcrawl.html');
const RULES_PATH = path.join(ROOT, 'js', 'psiu316-rules.js');
const JS_DIR = path.join(ROOT, 'js');

let htmlCache = null;
let rulesCache = null;

function readHtml() {
  if (htmlCache === null) htmlCache = fs.readFileSync(HTML_PATH, 'utf8');
  return htmlCache;
}

function readRulesSource() {
  if (rulesCache === null) {
    if (!fs.existsSync(RULES_PATH)) throw new Error('Нет файла js/psiu316-rules.js');
    rulesCache = fs.readFileSync(RULES_PATH, 'utf8');
  }
  return rulesCache;
}

function extractBlock(id) {
  const match = readHtml().match(new RegExp('<script id="' + id + '">([\\s\\S]*?)<\\/script>'));
  if (!match) throw new Error('В DaD_Hexcrawl.html нет блока <script id="' + id + '">');
  return match[1];
}

function loadRulesEngine() {
  // Ведущая перенос-строка и точка с запятой: хвостовой // -комментарий
  // в конце блока не проглотит return.
  return new Function(readRulesSource() + '\n;return PSIU316')();
}

function checkScriptSyntax(html) {
  for (const block of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(block[1]);
  if (!fs.existsSync(RULES_PATH)) throw new Error('Нет файла js/psiu316-rules.js');
  for (const file of fs.readdirSync(JS_DIR).filter((name) => name.endsWith('.js')).sort()) {
    new Function(fs.readFileSync(path.join(JS_DIR, file), 'utf8'));
  }
}

module.exports = { readHtml, readRulesSource, extractBlock, loadRulesEngine, checkScriptSyntax };
