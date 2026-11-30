/**
 * «Применить» из «Оценки» → «Улучшенный скрипт» подсвечивает нужную правку:
 * при focusRule целевой .fixitem получает класс fixitem--target (рендер-time,
 * виден без эффектов). Компонент рендерится через react-dom/server (esbuild).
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

const SRC = resolve(DESKTOP, 'src', 'tabs', 'RefactorTab.tsx');
const TMP = resolve(DESKTOP, 'src', 'tabs', `.RefactorTab.render-${process.pid}.mjs`);
let RefactorTab;

before(() => {
  esbuild.buildSync({
    entryPoints: [SRC],
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    outfile: TMP,
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  return import(pathToFileURL(TMP).href).then((m) => { RefactorTab = m.default; });
});

after(() => {
  if (existsSync(TMP)) rmSync(TMP, { force: true });
});

const { renderToStaticMarkup } = require('react-dom/server');
const { createElement } = require('react');

const analysis = {
  appName: 'T',
  script: 'Sales:\nLOAD Код, Коммент FROM x;',
  findings: [
    {
      ruleId: 'R001', severity: 'warning', domain: 'model', title: 'Неиспользуемое поле: Коммент',
      message: '', count: 1, recommendation: '',
      fix: { kind: 'dropField', payload: 'Коммент' },
    },
  ],
};

const render = (props) => renderToStaticMarkup(createElement(RefactorTab, {
  analysis, onNote: () => {}, ...props,
}));

test('render: правка с готовым fix видна в перечне', () => {
  const html = render({});
  assert.ok(html.includes('fixitem'), 'перечень правок не отрисовался');
  assert.ok(html.includes('R001'), 'правка R001 не в перечне');
});

test('render: focusRule подсвечивает целевую правку', () => {
  const html = render({ focusRule: 'R001' });
  assert.ok(html.includes('fixitem--target'), 'целевая правка не подсвечена');
  // Имя поля правки — рядом с подсвеченным элементом.
  const target = html.match(/<label[^>]*fixitem--target[^>]*>(.*?)<\/label>/s)?.[1] ?? '';
  assert.ok(target.includes('Удалить поле'), 'в цели не название правки');
});

test('render: без focusRule подсветки нет; чужой ruleId не подсвечивает', () => {
  assert.ok(!render({}).includes('fixitem--target'));
  assert.ok(!render({ focusRule: 'R999' }).includes('fixitem--target'), 'несуществующая правка подсвечена');
});
