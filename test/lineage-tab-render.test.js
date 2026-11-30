/**
 * «Формирование» (LineageTab) — рендер настоящего компонента на синтетическом
 * анализе (react-dom/server, без jsdom). Проверяется то, что раньше держалось
 * только «подстрокой в исходнике» и потому сломалось в 0.29–0.37: маркеры полей,
 * кольцо качества, легенда, предупреждение о нераскрытых включениях.
 *
 * Компонент — TSX: транслируется esbuild (зависимость vite) во временный
 * файл рядом с исходником (чтобы относительные импорты и react разрешались).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DESKTOP = resolve(ROOT, 'desktop');
const require = createRequire(resolve(DESKTOP, 'package.json'));
const esbuild = require('esbuild');

const SRC = resolve(DESKTOP, 'src', 'tabs', 'LineageTab.tsx');
const TMP = resolve(DESKTOP, 'src', 'tabs', `.LineageTab.render-${process.pid}.mjs`);
let LineageTab;

before(() => {
  const out = esbuild.transformSync(readFileSync(SRC, 'utf8'), { loader: 'tsx', format: 'esm', jsx: 'automatic' }).code;
  writeFileSync(TMP, out, 'utf8');
  return import(pathToFileURL(TMP).href).then((m) => { LineageTab = m.default; });
});

after(() => {
  if (existsSync(TMP)) rmSync(TMP, { force: true });
});

const { renderToStaticMarkup } = require('react-dom/server');
const { createElement } = require('react');

const field = (name, extra = {}) => ({
  name, key: false, incompleteKey: false, unused: false, problems: null, ...extra,
});
const probs = (sev, rules) => ({ error: sev === 'error' ? 1 : 0, warning: sev === 'warning' ? 1 : 0, info: sev === 'info' ? 1 : 0, total: 1, rules });
const table = (name, fields, extra = {}) => ({
  name, rows: 10, synthetic: false, keyFields: fields.filter((f) => f.key).map((f) => f.name), fields,
  problemsByType: { unusedFields: 0, unusedTable: 0, synthetic: 0, incompleteKeys: 0, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 0 },
  problems: null, ...extra,
});
const zero = { error: 0, warning: 0, info: 0 };

/** Анализ с одной секцией final (asBuilt/afterFix — те же таблицы, раскрыта только final). */
function analysisWith({ tables, links = [], modelScore = 90, skipped = [], script = 'LOAD a FROM x;', includeNotes = [] }) {
  const schema = { asBuilt: { tables, links }, final: { tables, links }, afterFix: { tables, links }, meta: {} };
  return {
    appName: 'T', script, includeNotes,
    summary: { domains: { model: { score: modelScore, verdict: modelScore >= 75 ? 'Отлично' : 'Требует внимания' } } },
    findings: [],
    ruleStats: ['R001', 'R002', 'R003'].map((id) => ({ id, domain: 'model', skipped: skipped.includes(id), note: skipped.includes(id) ? 'нет данных' : undefined })),
    schema,
  };
}

/** Ошибки/предупреждения React во время рендера — рендер без них. */
const reactErrors = [];
const render = (analysis) => {
  const orig = console.error;
  console.error = (...args) => { reactErrors.push(String(args[0]).slice(0, 200)); };
  try {
    return renderToStaticMarkup(createElement(LineageTab, { analysis }));
  } finally {
    console.error = orig;
  }
};

const count = (html, re) => (html.match(re) ?? []).length;

test('render: у поля ровно один маркер — ключ, проблема, неиспользуемое, удаляемое', () => {
  const tables = [
    table('Факты', [
      field('Код', { key: true }),                                  // только ключ
      field('Код2', { key: true, problems: probs('warning', [{ id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 }]), incompleteKey: true }), // ключ + проблема
      field('Сумма', { unused: true, problems: probs('warning', [{ id: 'R001', severity: 'warning', title: 'Неиспользуемое поле', count: 1 }]) }),          // неиспользуемое + проблема
      field('Коммент', { unused: true }),                           // только неиспользуемое
      field('Прим', { problems: probs('info', [{ id: 'R020', severity: 'info', title: 'Кардинальность', count: 1 }]) }),                                       // замечание
      field('Обычное'),
    ]),
    table('Справ', [field('Код', { key: true })]),
  ];
  const html = render(analysisWith({ tables, links: [{ from: 'факты', to: 'справ', field: 'код', kind: '1:1' }] }));
  const fields = [...html.matchAll(/<text[^>]*class="ms-field[^"]*"[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<title>.*?<\/title>/, ''));
  assert.ok(fields.length >= 7, `ожидаллись строки полей, найдено ${fields.length}`);
  for (const f of fields) {
    const dots = count(f, /●/g);
    assert.ok(dots <= 1, `у поля больше одной точки («${f.replace(/<[^>]+>/g, '')}»): ${dots}`);
  }
  const byName = (n) => fields.find((f) => f.replace(/<[^>]+>/g, '') === n);
  assert.equal(count(byName('● Код2'), /●/g), 1, 'ключ + проблема = одна точка, а не две-три');
  assert.ok(/ms-sev-warn/.test(byName('● Код2')), 'точка проблемы — класс важности');
  assert.ok(/ms-keymark/.test(byName('● Код')), 'у чистого ключа — точка ключа');
  assert.ok(byName('◦ Коммент').includes('◦'), 'неиспользуемое — кружок');
  assert.ok(!byName('Обычное').includes('●') && !byName('Обычное').includes('◦'), 'обычное поле без маркера');
});

test('render: кольцо качества не зелёное, когда проверки использования пропущены', () => {
  const tables = [table('T', [field('A')])];
  const full = render(analysisWith({ tables, modelScore: 90 }));
  assert.ok(/class="ring g"/.test(full), 'полная оценка 90 — зелёное кольцо');
  assert.ok(!full.includes('Оценка неполная'));
  const partial = render(analysisWith({ tables, modelScore: 90, skipped: ['R001'] }));
  assert.ok(!/class="ring g"/.test(partial), 'неполная оценка — кольцо не зелёное');
  assert.ok(/class="ring y"/.test(partial), 'неполная оценка 90 — жёлтое кольцо');
  assert.ok(partial.includes('Оценка неполная'));
  const lowPartial = render(analysisWith({ tables, modelScore: 40, skipped: ['R001'] }));
  assert.ok(/class="ring r"/.test(lowPartial), 'низкий балл остаётся красным');
});

test('render: легенда перечисляет обозначения схемы', () => {
  const html = render(analysisWith({ tables: [table('T', [field('A')])] }));
  const legend = html.match(/<div class="legend"[^>]*>(.*?)<\/div><\/div>/)?.[1] ?? '';
  for (const word of ['ключевое поле', 'неполный ключ', 'неиспользуемое поле', 'перегрузк', 'M:N', 'удалена (DROP)']) {
    assert.ok(legend.includes(word), `в легенде нет «${word}»`);
  }
});

test('render: предупреждение о нераскрытых включениях — путь и строка; комментарий не считается', () => {
  const tables = [table('T', [field('A')])];
  const script = ['// $(include=lib://X/old.qvs);', '$(must_include=lib://X/missing.qvs);', 'LOAD a FROM x;'].join('\n');
  const html = render(analysisWith({ tables, script, includeNotes: ['Файл не найден: extra.qvs'] }));
  const alert = html.match(/<div class="card"[^>]*role="alert"[^>]*>(.*?)<\/div><div class="card"/)?.[1] ?? '';
  assert.ok(alert.includes('включения не раскрыты'), 'заголовок предупреждения');
  assert.ok(alert.includes('lib://X/missing.qvs (строка 2)'), 'путь и строка нераскрытого');
  assert.ok(!alert.includes('old.qvs'), 'закомментированное включение не названо');
  assert.ok(alert.includes('Файл не найден: extra.qvs'), 'заметки включений показаны');
  const clean = render(analysisWith({ tables }));
  assert.ok(!clean.includes('включения не раскрыты'), 'без включений предупреждения нет');
});

test('render: без ошибок React в консоли (например, <title> с массивом детей)', () => {
  const tables = [
    table('Факты', [
      field('Код', { key: true, incompleteKey: true }),
      field('Сумма', { unused: true, removedByFix: true }),
    ], { dropped: true, problemsByType: { unusedFields: 1, unusedTable: 0, synthetic: 1, incompleteKeys: 0, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 80 } }),
  ];
  reactErrors.length = 0;
  render(analysisWith({ tables }));
  assert.deepEqual(reactErrors, []);
});

test('render: у пары таблиц с несколькими связями — одна подпись с «+N»', () => {
  const tables = [table('A', [field('Код', { key: true })]), table('B', [field('Код', { key: true })])];
  const links = [
    { from: 'a', to: 'b', field: 'код', kind: '1:1' },
    { from: 'b', to: 'a', field: 'код', kind: 'm:n' },
  ];
  const html = render(analysisWith({ tables, links }));
  const labels = [...html.matchAll(/class="ms-linklabel"[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.equal(labels.length, 1, `подписей связи больше одной: ${JSON.stringify(labels)}`);
  assert.ok(labels[0].includes('+1'), `в подписи пары нет «+1»: ${labels[0]}`);
});
