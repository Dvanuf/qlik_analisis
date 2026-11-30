/**
 * Вкладка «Правила» (этап 3 плана развития).
 *
 * Редактор правил: включение/выключение, важность, пороги (R009, R012),
 * список исключений для S002. Настройки сохраняются в файл конфигурации,
 * его можно экспортировать и импортировать.
 */
import { useMemo, useState } from 'react';
import type { DomainId, RuleInfo, RulesConfig } from '../types.js';
import { ALL_RULES } from '../../../src/rules/index.js';
import { DEFAULT_DISABLED_RULES } from '../../../src/rules/settings.js';
import { extraDisabledRules } from '../../../src/rules/config.js';

/** Подписи доменов — как в остальном интерфейсе. */
const DOMAIN_LABELS: Record<DomainId, string> = {
  model: 'Модель данных',
  script: 'Скрипт загрузки',
  dash: 'Дашборд и объекты',
  expr: 'Меры и выражения',
  vars: 'Переменные',
  conn: 'Подключения и окружение',
};

const SEVERITIES = [
  { id: 'error', label: 'Ошибка' },
  { id: 'warning', label: 'Предупреждение' },
  { id: 'info', label: 'Замечание' },
];

/** Пороги, которые можно менять в редакторе. */
const THRESHOLD_FIELDS: Record<string, { key: string; label: string; hint: string }[]> = {
  R009: [{ key: 'maxDistinct', label: 'Сколько уникальных значений', hint: 'Поле-константа: 1 — одно значение' }],
  R012: [
    { key: 'minRows', label: 'Минимум строк', hint: 'Поле считается плотным начиная с этого числа строк' },
    { key: 'minDistinctRatio', label: 'Доля уникальных значений', hint: 'Отношение уникальных значений к числу строк' },
  ],
  R017: [
    { key: 'maxObjects', label: 'Сколько объектов на листе', hint: 'Больше этого — находка о перегруженном листе' },
  ],
  P001: [
    { key: 'minUses', label: 'Сколько объектов', hint: 'В скольких объектах повторяется выражение' },
    { key: 'minLength', label: 'Минимальная длина выражения', hint: 'Короче — не сообщаем: простые ссылки на поле повторяются естественно' },
  ],
  R020: [
    { key: 'maxDistinctRatio', label: 'Доля уникальных значений', hint: 'Начиная с этой доли поле считается высококардинальным' },
  ],
};

type Props = {
  ruleInfo: RuleInfo | null;
  rulesConfig: RulesConfig | null;
  countsByRule: Record<string, number>;
  onSave: (config: RulesConfig) => void;
  onExport: () => void;
  onImport: () => void;
  /** Каталог всех правил в Excel. */
  onExportCatalog: () => void;
};

export default function RulesTab(props: Props) {
  const { ruleInfo, rulesConfig, countsByRule, onSave, onExport, onImport, onExportCatalog } = props;
  const [cat, setCat] = useState('all');
  // Фильтр по домену — «какая забота», а не «в каком файле лежит правило».
  const [domain, setDomain] = useState<'all' | DomainId>('all');
  const [search, setSearch] = useState('');

  const rules = useMemo(() => {
    const all = ruleInfo?.rules ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((r) => {
      if (cat !== 'all' && r.category !== cat) return false;
      if (domain !== 'all' && r.domain !== domain) return false;
      if (q) {
        const hay = `${r.id} ${r.title} ${r.description} ${r.recommendation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ruleInfo, cat, domain, search]);

  const categories = ruleInfo?.categories ?? [];

  /** Изменение настроек: правило отключается, важность меняется, пороги задаются. */
  const update = (mutate: (rules: RulesConfig['rules']) => RulesConfig['rules']) => {
    if (!rulesConfig) return;
    onSave({ rules: mutate({ ...rulesConfig.rules }) });
  };

  const isDisabled = (id: string) => (rulesConfig?.rules.disabled ?? []).includes(id);

  // Выключенных сверх дефолта: именно они незаметно снимают проверки
  // (живой кейс «нет оценок» — 57 правил в disabled, включая модель).
  // Считаем поимённо, а не «всего − дефолт»: иначе счётчик врал, когда часть
  // дефолтных правил включена. Кнопка включает только лишние и не трогает
  // выбор пользователя по дефолтным.
  const extraDisabled = extraDisabledRules(rulesConfig?.rules.disabled ?? []);

  /** Включить правила, выключенные сверх заводского дефолта. */
  const resetDisabled = () => update((rules) => ({
    ...rules,
    disabled: (rules.disabled ?? []).filter((id) => DEFAULT_DISABLED_RULES.includes(id)),
  }));

  const toggleRule = (id: string) => update((rules) => ({
    ...rules,
    disabled: rules.disabled.includes(id)
      ? rules.disabled.filter((x) => x !== id)
      : [...rules.disabled, id],
  }));

  const setSeverity = (id: string, severity: string) => update((rules) => ({
    ...rules,
    severity: { ...rules.severity, [id]: severity },
  }));

  const setThreshold = (id: string, key: string, value: number) => update((rules) => ({
    ...rules,
    thresholds: {
      ...rules.thresholds,
      [id]: { ...(rules.thresholds[id] ?? {}), [key]: value },
    },
  }));

  const setExcludedTables = (id: string, tables: string[]) => update((rules) => ({
    ...rules,
    exclusions: {
      ...rules.exclusions,
      [id]: { ...(rules.exclusions[id] ?? {}), tables },
    },
  }));

  const excludedTables = (id: string) => (rulesConfig?.rules.exclusions?.[id]?.tables ?? []).join(', ');

  /** Пресет: Строгий — всё включено; Стандартный — дефолт (шумные выключены);
   *  Только ошибки — предупреждения и замечания выключены. */
  const applyPreset = (name: 'strict' | 'standard' | 'errors-only') => {
    if (!rulesConfig) return;
    let disabled: string[] = [];
    if (name === 'standard') {
      disabled = [...DEFAULT_DISABLED_RULES];
    } else if (name === 'errors-only') {
      disabled = ALL_RULES.filter((r) => r.severity !== 'error').map((r) => r.id);
    }
    onSave({ ...rulesConfig, rules: { ...rulesConfig.rules, disabled } });
  };

  /** Правка одного веса/потолка в разделе scoring. */
  const setScoringValue = (path: string, raw: string) => {
    if (!rulesConfig) return;
    const num = Number(raw.replace(',', '.'));
    if (!Number.isFinite(num) || num < 0) return;
    const [group, key] = path.split('.');
    const base = { ...(rulesConfig.scoring ?? {}) } as Record<string, unknown>;
    if (key) {
      const sub = { ...((base[group] as Record<string, number>) ?? {}) };
      sub[key] = num;
      base[group] = sub;
    } else {
      base[group] = num;
    }
    onSave({ ...rulesConfig, scoring: base } as RulesConfig);
  };

  return (
    <section className="card wide">
      <h2>Каталог правил ({ruleInfo?.total ?? 0})</h2>

      <div className="toolbar">
        <button className={cat === 'all' ? 'active' : ''} onClick={() => setCat('all')}>Все категории</button>
        {categories.map((c) => (
          <button key={c.name} className={cat === c.name ? 'active' : ''} onClick={() => setCat(c.name)}>
            {c.name} <span className="n">{c.count}</span>
          </button>
        ))}
        <span className="sep" />
        <button className={domain === 'all' ? 'active' : ''} onClick={() => setDomain('all')}>
          Все домены
        </button>
        {(ruleInfo?.domains ?? []).map((d) => (
          <button
            key={d.id}
            className={domain === d.id ? 'active' : ''}
            onClick={() => setDomain(d.id)}
            title={`Домен «${d.label}»`}
          >
            {d.label} <span className="n">{d.count}</span>
          </button>
        ))}
        <input
          className="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по правилу или описанию…"
        />
        <span className="muted">показано {rules.length}</span>
      </div>

      {/* Пресеты настроек (ТЗ этап 4): Строгий / Стандартный / Только ошибки. */}
      <div className="toolbar">
        <span className="muted">Пресет</span>
        <button onClick={() => applyPreset('strict')}>Строгий</button>
        <button onClick={() => applyPreset('standard')}>Стандартный</button>
        <button onClick={() => applyPreset('errors-only')}>Только ошибки</button>
        <span className="muted small" style={{ marginLeft: 'auto' }}>
          Пресет заменяет список отключённых правил; примените «Сохранить настройки».
        </span>
      </div>

      {/* Честный счётчик выключенных + сброс к заводскому дефолту (аудит 0.30.0):
          лишние правила в disabled незаметно снимают проверки — «нет оценок». */}
      {extraDisabled.length > 0 && (
        <div className="warn row" style={{ gap: 10, alignItems: 'center' }}>
          <span>
            ⚠ Выключено правил сверх дефолта: <b>{extraDisabled.length}</b> — проверки,
            которые они выполняют, не запускаются (в «Оценке» и «Формировании»
            будет «Оценка неполная»).
          </span>
          <span className="grow" />
          <button onClick={resetDisabled} title="Вернуть заводский набор выключенных правил">
            Включить всё сверх дефолта
          </button>
        </div>
      )}

      <div className="actions">
        <button className="primary" onClick={() => rulesConfig && onSave(rulesConfig)} disabled={!rulesConfig}>
          Сохранить настройки
        </button>
        <button onClick={onExportCatalog}>Каталог правил (Excel)</button>
        <button onClick={onExport} disabled={!rulesConfig}>Экспорт в файл…</button>
        <button onClick={onImport}>Импорт из файла…</button>
        <span className="muted small">
          Настройки применяются к следующему анализу и хранятся в файле rules.json рядом с данными приложения.
        </span>
      </div>

      {/* Настройки оценки: веса и потолки формулы v2 (rules.json -> scoring). */}
      {rulesConfig && (
        <div className="card" style={{ margin: '12px 0' }}>
          <h3>Настройки оценки</h3>
          <div className="scorecfg">
            {([
              ['weights.error', 'Штраф за ошибку'],
              ['weights.warning', 'Штраф за предупреждение'],
              ['weights.info', 'Штраф за замечание'],
              ['ceilings.error', 'Потолок: ошибки'],
              ['ceilings.warning', 'Потолок: предупреждения'],
              ['ceilings.info', 'Потолок: замечания'],
              ['wastedCeiling', 'Потолок: лишние данные'],
            ] as [string, string][]).map(([path, label]) => {
              const [group, key] = path.split('.');
              const scoring = rulesConfig.scoring as unknown as Record<string, Record<string, number> | number>;
              const value = key ? (scoring?.[group] as Record<string, number>)?.[key] : scoring?.[group];
              return (
                <label key={path}>
                  {label}
                  <input
                    type="text"
                    inputMode="decimal"
                    value={String(value ?? '')}
                    onChange={(e) => setScoringValue(path, e.target.value)}
                  />
                </label>
              );
            })}
            <p className="muted small" style={{ gridColumn: '1 / -1', margin: 0 }}>
              Балл = 100 − штрафы; вес паттерна растёт как 1 + log2(мест). Версия формулы записана в истории прогонов.
            </p>
          </div>
        </div>
      )}

      <table className="rules">
        <thead>
          <tr>
            <th>ID</th><th>Домен</th><th>Категория</th><th>Правило</th><th>Включено</th>
            <th>Важность</th><th>Пороги</th><th>Исключения</th><th>Срабатываний</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => {
            const off = isDisabled(r.id);
            const severity = rulesConfig?.rules.severity?.[r.id] ?? r.severity;
            const thresholds = rulesConfig?.rules.thresholds?.[r.id] ?? {};
            const thresholdFields = THRESHOLD_FIELDS[r.id] ?? [];
            return (
              <tr key={r.id} className={off ? 'off' : ''}>
                <td><code>{r.id}</code></td>
                <td className="hint">{r.domain ? DOMAIN_LABELS[r.domain] : '—'}</td>
                <td>{r.category}</td>
                <td title={r.description}>
                  <b>{r.title}</b>
                  <div className="muted small">{r.description}</div>
                  <div className="muted small">Рекомендация: {r.recommendation}</div>
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={!off}
                    onChange={() => toggleRule(r.id)}
                    aria-label={`Включить правило ${r.id}`}
                  />
                </td>
                <td>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(r.id, e.target.value)}
                    aria-label={`Важность правила ${r.id}`}
                  >
                    {SEVERITIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </td>
                <td>
                  {thresholdFields.length === 0 && <span className="muted small">—</span>}
                  {thresholdFields.map((f) => (
                    <div key={f.key} className="row" title={f.hint}>
                      <span className="muted small">{f.label}:</span>
                      <input
                        type="number"
                        step="any"
                        value={String(thresholds[f.key] ?? '')}
                        onChange={(e) => setThreshold(r.id, f.key, Number(e.target.value))}
                        aria-label={`${f.label} правила ${r.id}`}
                      />
                    </div>
                  ))}
                </td>
                <td>
                  {r.id === 'S002' ? (
                    <input
                      type="text"
                      value={excludedTables(r.id)}
                      placeholder="через запятую"
                      onChange={(e) => setExcludedTables(r.id, e.target.value.split(',').map((s) => s.trim()).filter(Boolean))}
                      aria-label="Таблицы-исключения для S002"
                    />
                  ) : <span className="muted small">—</span>}
                </td>
                <td><b>{countsByRule[r.id] ?? 0}</b></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
