/**
 * Мастер «Подключения»: шаг «Выбрать приложение» закрывается галочками пакета.
 * Регрессия: currentStep зависел только от appId, который галочки не задают,
 * и мастер застревал на шаге 3 после отметки приложений.
 *
 * Компонент — TSX: транслируется esbuild (зависимость vite), сам рендер не нужен.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = resolve(HERE, '..', 'desktop');
const require = createRequire(resolve(DESKTOP, 'package.json'));
const esbuild = require('esbuild');

const SRC = resolve(DESKTOP, 'src', 'tabs', 'ConnectTab.tsx');
const TMP = resolve(DESKTOP, 'src', 'tabs', `.ConnectTab.mod-${process.pid}.mjs`);
let mod;

before(() => {
  // Бандл: локальные импорты (filters.ts и др.) встроятся, react останется внешним.
  esbuild.buildSync({
    entryPoints: [SRC],
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    outfile: TMP,
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  return import(pathToFileURL(TMP).href).then((m) => { mod = m; });
});

after(() => {
  if (existsSync(TMP)) rmSync(TMP, { force: true });
});

test('wizardStep: таблица истинности мастера', () => {
  const w = mod.wizardStep;
  assert.equal(w(false, false, false), 0, 'не вошли → шаг 1');
  assert.equal(w(true, false, false), 1, 'вошли, списка нет → шаг 2');
  assert.equal(w(true, true, false), 2, 'список есть, ничего не выбрано → шаг 3');
  assert.equal(w(true, true, true), 3, 'выбрано → шаг 4');
});

test('wizardStep: галочки пакета закрывают шаг «Выбрать приложение»', () => {
  // Регрессия: appSelected был только Boolean(appId), а галочки его не задают.
  // В компоненте appSelected = Boolean(appId) || selectedIds.length > 0 —
  // проверяем, что третий аргумент от галочек доводит мастер до шага 4.
  const src = readFileSync(SRC, 'utf8');
  assert.ok(src.includes('selectedIds.length > 0'), 'выбор галочками не учитывается в appSelected');
  assert.equal(mod.wizardStep(true, true, true), 3);
});

test('в «Подключении» нет выдуманного «49 правил» (число — только из ядра)', () => {
  const src = readFileSync(SRC, 'utf8');
  assert.ok(!src.includes('?? 49'), 'fallback 49 правил остался');
});
