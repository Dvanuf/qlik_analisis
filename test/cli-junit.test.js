/**
 * CLI: --junit пишется и тогда, когда --fail-on возвращает код 1.
 * Регрессия 0.35.0: выход по порогу стоял до записи — CI без отчёта.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cli = resolve('bin/analyze.js');
/** Скрипт с предупреждением: RESIDENT на таблицу, которой нет. */
const script = 'T:\nLOAD a, b\nRESIDENT S;\nDROP FIELD a;\n';

function run(args) {
  const dir = mkdtempSync(join(tmpdir(), 'qa-cli-junit-'));
  const scriptPath = join(dir, 'w.qvs');
  const junitPath = join(dir, 'junit.xml');
  writeFileSync(scriptPath, script, 'utf8');
  try {
    const r = spawnSync(process.execPath, [cli, '--script', scriptPath, '--junit', junitPath, ...args], { encoding: 'utf8' });
    const junit = existsSync(junitPath) ? readFileSync(junitPath, 'utf8') : null;
    return { ...r, junit };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('cli --junit: отчёт на диске при провале --fail-on warning (код 1)', () => {
  const r = run(['--fail-on', 'warning']);
  assert.equal(r.status, 1, `stdout: ${r.stdout}\nstderr: ${r.stderr}`);
  assert.ok(r.junit, 'JUnit-файл не записан');
  assert.ok(r.junit.includes('<testsuite name="w.qvs"'), 'testsuite с именем скрипта');
  assert.ok(r.junit.includes('<failure'), 'находки — failure');
});

test('cli --junit: без порога — код 0 и тот же отчёт', () => {
  const r = run([]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.junit?.includes('<failure'));
});
