/**
 * Счётчик «выключено сверх дефолта» на вкладке «Правила» — поимённо.
 * Регрессия 0.30.0: «всего − 16» врало при включённой части дефолтных.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extraDisabledRules } from '../src/rules/config.js';
import { DEFAULT_DISABLED_RULES } from '../src/rules/settings.js';

const someDefault = DEFAULT_DISABLED_RULES.slice(0, 3);

test('extraDisabledRules: 10 лишних → 10', () => {
  const extra = Array.from({ length: 10 }, (_, i) => `X${i}`);
  assert.deepEqual(extraDisabledRules([...DEFAULT_DISABLED_RULES, ...extra]), extra);
});

test('extraDisabledRules: дефолт + 5 → 5; пусто → 0; неопределено → 0', () => {
  const extra = ['A', 'B', 'C', 'D', 'E'];
  assert.deepEqual(extraDisabledRules([...DEFAULT_DISABLED_RULES, ...extra]), extra);
  assert.deepEqual(extraDisabledRules([]), []);
  assert.deepEqual(extraDisabledRules(undefined), []);
  // Повторы не задваивают счётчик.
  assert.deepEqual(extraDisabledRules(['A', 'A', ...someDefault]), ['A']);
});

test('extraDisabledRules: часть дефолта включена — лишние считаются полностью (а не «всего − 16»)', () => {
  // Старая формула дала бы 3 + 5 − 16 = −8 → предупреждение скрыто.
  assert.equal(extraDisabledRules([...someDefault, 'A', 'B', 'C', 'D', 'E']).length, 5);
  // Все дефолтные включены, лишних нет → 0 (старая формула: 0 − 16).
  assert.deepEqual(extraDisabledRules(someDefault), []);
});
