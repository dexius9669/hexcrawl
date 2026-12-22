'use strict';
// Общий харнесс раннеров tests/rules316/run-*.js.
// Этап 1 плана рефакторинга (REFACTOR_PLAN.md): единый счётчик, лог и завершение.
function createRunner() {
  const state = { passed: 0, failed: 0, failures: [] };

  function test(name, fn) {
    try {
      fn();
      state.passed++;
      console.log('ok   ' + name);
    } catch (err) {
      state.failed++;
      state.failures.push({ name, err });
      console.log('FAIL ' + name + '\n     ' + (err && err.message ? err.message : err));
    }
  }

  function finish() {
    console.log('\n' + state.passed + ' passed, ' + state.failed + ' failed');
    if (state.failed) {
      state.failures.forEach(f => console.log('\n[' + f.name + ']\n' + (f.err && f.err.stack ? f.err.stack : f.err)));
      process.exit(1);
    }
  }

  return { test, state, finish };
}

module.exports = { createRunner };