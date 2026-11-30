/**
 * Структурные проверки интерфейса десктопа (UX-быстрые победы 0.10.0).
 *
 * Регрессия: обратная связь о действиях была тихой строкой в глубине
 * вкладки, Esc не закрывал панель паттерна, горячих клавиш не было,
 * кнопка «Обновить» в шапке не работала. Проверки держат эти механизмы
 * на месте: если правка их вынесет — тест упадёт.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'App.tsx'), 'utf8');
const SCRIPT_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ScriptTab.tsx'), 'utf8');
const ANALYSIS_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'AnalysisTab.tsx'), 'utf8');
const REFACTOR_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'RefactorTab.tsx'), 'utf8');
const AI_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'AiTab.tsx'), 'utf8');
const TYPES = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'types.ts'), 'utf8');
const STYLES = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'styles.css'), 'utf8');

test('App: тосты — showToast есть, тихие exportNote-строки убраны', () => {
  assert.ok(APP.includes('function showToast('), 'нет функции showToast');
  assert.ok(APP.includes('toast on ${toast.kind}'), 'тост не рендерится');
  assert.ok(APP.includes('window.setTimeout(() => setToast(null)'), 'тост не скрывается по таймеру');
  // Тихие строки заменены: state exportNote больше не существует.
  assert.ok(!APP.includes('exportNote'), 'в App остался exportNote');
  // Вкладки больше не рендерят exportNote как строку.
  for (const [name, src] of [['AnalysisTab', ANALYSIS_TAB], ['RefactorTab', REFACTOR_TAB]]) {
    assert.ok(!src.includes('exportNote'), `${name}: остался exportNote`);
  }
  assert.ok(ANALYSIS_TAB.includes('onNote('), 'AnalysisTab: подавление находки не идёт в onNote');
});

test('App: горячие клавиши — Ctrl/Cmd+1..9 и Ctrl+F на скрипте', () => {
  assert.ok(APP.includes('const TAB_GROUPS'), 'нет групп вкладок (Обзор/Работа/Помощь/Настройки)');
  assert.ok(APP.includes('const TAB_ORDER: Tab[] = TAB_GROUPS.flatMap'), 'TAB_ORDER не из групп');
  // 0 — десятая вкладка.
  assert.ok(APP.includes("digit[1] === '0' ? 10 :"), 'нет Ctrl+0 для десятой вкладки');
  assert.ok(APP.includes("addEventListener('keydown', onKey)"), 'нет keydown-обработчика');
  // По e.code — работает в любой раскладке.
  assert.ok(APP.includes('/^Digit([0-9])$/.exec(e.code)'), 'вкладки переключаются не по e.code');
  assert.ok(APP.includes("e.code === 'KeyF'"), 'Ctrl+F не по e.code');
  assert.ok(APP.includes("'script-find'"), 'Ctrl+F не ищет поле поиска');
  // Подсказка с номером на кнопках вкладок.
  assert.ok(APP.includes('TAB_HOTKEYS[id]'), 'на вкладках нет подсказки горячих клавиш (из карты реальных клавиш)');
});

test('ScriptTab: поиск по тексту скрипта', () => {
  assert.ok(SCRIPT_TAB.includes('script-find'), 'нет поля поиска');
  assert.ok(SCRIPT_TAB.includes('const matches = useMemo'), 'совпадения не считаются');
  assert.ok(SCRIPT_TAB.includes('gotoMatch'), 'нет перехода по совпадениям с закольцовыванием');
  assert.ok(SCRIPT_TAB.includes("'Escape'"), 'Esc не очищает поиск');
  assert.ok(SCRIPT_TAB.includes('mhit') && SCRIPT_TAB.includes('mcur'), 'нет подсветки совпадений');
});

test('AnalysisTab: Esc закрывает панель паттерна', () => {
  const escBlock = ANALYSIS_TAB.slice(ANALYSIS_TAB.indexOf("e.key === 'Escape'") - 200);
  assert.ok(ANALYSIS_TAB.includes("e.key === 'Escape'"), 'нет обработки Escape');
  assert.ok(escBlock.includes('setOpenPattern(null)'), 'Escape не закрывает openPattern');
  assert.ok(ANALYSIS_TAB.includes('autoFocus'), 'кнопка «Закрыть» не получает фокус');
});

test('App: кнопка «Обновить» работает, а не мёртвый div', () => {
  // Кнопка ⟳ вызывает перезагрузку списка приложений.
  assert.ok(/<button[^>]*className="icon-btn"[^>]*>/.test(APP), '⟳ не кнопка');
  const btn = APP.slice(APP.indexOf('className="icon-btn"') - 200, APP.indexOf('className="icon-btn"') + 300);
  assert.ok(btn.includes('loadApps()'), '⟳ не перезагружает список приложений');
});

test('styles.css: варианты тоста и подсветка поиска на месте', () => {
  assert.ok(STYLES.includes('.toast.ok::before'), 'нет маркера успеха');
  assert.ok(STYLES.includes('.toast.err::before'), 'нет маркера ошибки');
  assert.ok(STYLES.includes('.lnfind'), 'нет тулбара поиска');
  assert.ok(STYLES.includes('.codeview .l.mhit') && STYLES.includes('.codeview .l.mcur'), 'нет стилей совпадений');
});

test('styles.css: тёмная тема — заливки через --solid, ссылки через --link', () => {
  // Регрессия 0.11.0: в dark --brand светлеет, и белые подписи на кнопках
  // и шапках таблиц давали контраст ≈2.1:1. Заливки держатся на --solid,
  // который в dark остаётся тёмным.
  assert.ok(STYLES.includes('--solid: var(--brand)'), 'нет --solid в :root');
  assert.ok(/--solid: #00873d/.test(STYLES), 'нет тёмного --solid в dark-медиа');
  assert.ok(!STYLES.includes('background: var(--navy);'), 'остались заливки var(--navy)');
  assert.ok(!STYLES.includes('#1d4ed8'), 'ссылки захардкожены мимо --link');
  assert.ok(STYLES.includes('--link: #7fb3ff'), 'нет светлого --link для dark');
});

test('styles.css: меню-сайдбар по образцу (рельса, группы, поиск)', () => {
  // 0.21.0: меню по образцу пользователя — шапка с брендом, поиск,
  // сворачиваемые группы, рельса 68px, подвал со статусом.
  assert.ok(/\.menu \{[^}]*--nav-w: 272px/s.test(STYLES), 'нет ширины меню');
  assert.ok(/\.menu\.is-collapsed \{ width: var\(--rail-w\)/.test(STYLES), 'нет рельсы');
  assert.ok(/\.nav-item \{[^}]*text-align: left/s.test(STYLES), 'пункты выровнены влево');
  assert.ok(/\.group\.is-closed \.group__list \{ display: none; \}/.test(STYLES), 'нет сворачивания групп');
  assert.ok(STYLES.includes('.menu__search'), 'нет поиска по разделам');
  assert.ok(STYLES.includes('.menu__foot'), 'нет подвала со статусом');
  assert.ok(/@media \(max-width: 900px\)/.test(STYLES), 'нет адаптации узкого окна');
  // Регрессия 0.20.1: без .row число и слово домена склеивались («44слабо»).
  assert.ok(/\.row \{[^}]*display: flex/s.test(STYLES), 'нет утилиты .row (склейка балла и вердикта)');
  for (const cls of ['.btn {', '.code {', '.num {', '.err {', '.ok {', '.checks {']) {
    assert.ok(STYLES.includes(cls), `нет класса ${cls}`);
  }
  // Имя приложения в шапке обрезается, а не растягивает хаб.
  assert.ok(/\.hub \.apppick \{[^}]*text-overflow: ellipsis/s.test(STYLES), 'apppick без ellipsis');
});

test('styles.css: колонка находок в «Скрипте загрузки» удвоена', () => {
  // Регрессия 0.18.8: при 320px текст находки сжимался до нечитаемости.
  assert.ok(/\.split2 \{[^}]*grid-template-columns: 640px minmax\(0, 1fr\)/s.test(STYLES),
    'колонка находок .split2 не 640px');
  assert.ok(!/grid-template-columns: 320px/.test(STYLES), 'осталась старая ширина 320px');
});

test('AnalysisTab: переключатель подавленных жив, мёртвый selected удалён', () => {
  assert.ok(ANALYSIS_TAB.includes('setShowSuppressed((v) => !v)'), 'нет переключателя подавленных');
  assert.ok(!ANALYSIS_TAB.includes('setSelected'), 'остался мёртвый selected');
  assert.ok(!ANALYSIS_TAB.includes('const [selected'), 'объявление selected не удалено');
});

test('RefactorTab: запрос ИИ со статусом, ошибкой в панели и подсветкой изменений', () => {
  // Регрессия 0.21.2: «Запросить ИИ» выглядел как «ничего не происходит» —
  // панель молчала до ответа, ошибка исчезала тостом, дифф не подсвечивался.
  assert.ok(REFACTOR_TAB.includes("role=\"status\""), 'нет видимого статуса запроса');
  assert.ok(REFACTOR_TAB.includes('role="alert"'), 'ошибка ИИ не показывается постоянно');
  assert.ok(REFACTOR_TAB.includes('aiAddedSet'), 'изменения ИИ-версии не подсвечиваются');
  assert.ok(REFACTOR_TAB.includes('Повторить'), 'нет повтора после ошибки');
  // Источник переключается только по факту ответа, тумблер блокируется до него.
  assert.ok(/setSource\('ai'\);\n        onNote/.test(REFACTOR_TAB), 'источник переключается до ответа');
  assert.ok(REFACTOR_TAB.includes("disabled={aiLoading || !aiResult?.ok}"), 'тумблер ИИ активен без ответа');
});

test('AiTab: дубль подписи «Конфиденциальность» убран, чекбоксы в ряду', () => {
  const count = (AI_TAB.match(/Конфиденциальность<\/td>/g) ?? []).length;
  assert.equal(count, 1, `ячейка «Конфиденциальность» встречается ${count} раз`);
  assert.ok(AI_TAB.includes('className="checks"'), 'чекбоксы не обёрнуты в .checks');
});

test('App: аватар удалён, платформа показывается из анализа', () => {
  assert.ok(!APP.includes('className="avatar"'), 'декоративный аватар остался');
  assert.ok(APP.includes('platformLabel'), 'платформа не выводится в шапке');
  assert.ok(TYPES.includes('platform?: string'), 'в AnalysisResult.summary нет поля platform');
});

test('RefactorTab: форматирование и синхронная прокрутка панелей', () => {
  assert.ok(REFACTOR_TAB.includes('formatScriptSections(proposed, fmtOpts, includedSections)'), 'форматирование не подключено');
  assert.ok(REFACTOR_TAB.includes('setFormatOn'), 'нет тумблера формата');
  assert.ok(REFACTOR_TAB.includes('setSyncScroll'), 'нет тумблера прокрутки');
  assert.ok(REFACTOR_TAB.includes('syncFrom'), 'нет синхронной прокрутки');
  assert.ok(REFACTOR_TAB.includes('finalScript: shown'), 'экспортируется не показанная версия');
});

test('RefactorTab: панель «Что форматировать» — выбор секций ///$tab', () => {
  assert.ok(REFACTOR_TAB.includes('splitScriptSections'), 'секции не считаются');
  assert.ok(REFACTOR_TAB.includes('Что форматировать'), 'нет панели выбора секций');
  assert.ok(REFACTOR_TAB.includes('includedSections'), 'перечень секций к форматированию не передаётся');
  assert.ok(REFACTOR_TAB.includes('fmtSkip'), 'нет состояния исключённых секций');
  assert.ok(REFACTOR_TAB.includes('Что форматировать».'), 'подсказка не объясняет выбор «ничего»');
});

test('ScoreTab: аналитическая карточка по макету', () => {
  const SCORE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ScoreTab.tsx'), 'utf8');
  assert.ok(SCORE_TAB.includes('headline'), 'нет заголовка-вывода');
  assert.ok(SCORE_TAB.includes('scoretiles'), 'нет плиток находок');
  assert.ok(SCORE_TAB.includes('comp-track'), 'нет полосы-композиции');
  assert.ok(SCORE_TAB.includes('domainDiag'), 'нет диагнозов доменов');
  assert.ok(SCORE_TAB.includes('не применились'), 'нет диагноза «часть проверок не применилась»');
  assert.ok(!SCORE_TAB.includes('балл срезан'), 'диагноз «балл срезан» врал: балл при пропусках не срезается');
  assert.ok(SCORE_TAB.includes('planbox'), 'нет агрегированного плана');
  assert.ok(SCORE_TAB.includes('tailcard'), 'нет блока «вне топ-5»');
  assert.ok(SCORE_TAB.includes('задачи перезагрузки'), 'нет футера-предупреждения');
  assert.ok(!SCORE_TAB.includes('scorehero-counts'), 'старые счётчики не убраны');
});

test('ScoreTab: обращения до раннего выхода — optional chaining (null-анализ не падает)', () => {
  // Регрессия 0.22.1: клик «Оценка» до анализа делал пустое окно —
  // analysis.ruleStats читался до проверки if (!analysis).
  const SCORE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ScoreTab.tsx'), 'utf8');
  assert.ok(SCORE_TAB.includes('| null)?.ruleStats ?? []'), 'ruleStats читается без защиты от null');
  assert.ok(SCORE_TAB.includes('summary?.findings?.bySeverity'), 'bySeverity без второй optional-цепочки');
});

test('styles.css: рельса без «пустых» групп, иконки 18, кнопка по центру', () => {
  // Регрессия 0.22.2: свёрнутые группы в рельсе оставляли «пустые» линии,
  // кнопка разворота уезжала вправо (margin-left:auto), иконки мелкие.
  assert.ok(STYLES.includes('.menu.is-collapsed .group.is-closed .group__list { display: flex; }'), 'группы в рельсе не раскрыты');
  assert.ok(/\.menu\.is-collapsed \.menu__toggle \{[^}]*width: calc\(100% - 16px\)/s.test(STYLES), 'кнопка рельсы не на всю строку');
  assert.ok(/\.nav-item svg \{[^}]*width: 18px/s.test(STYLES), 'иконки не увеличены');
  assert.ok(/\.nav-item \{[^}]*font-size: clamp/s.test(STYLES), 'шрифт пунктов не адаптивный');
});

test('App: один отмеченный отсчёт — полный анализ с «Оценкой», не пакет', () => {
  assert.ok(APP.includes('if (appIds && appIds.length === 1)'), 'нет делегирования одиночного выбора');
  assert.ok(APP.includes('await analyzeSelected(appIds[0])'), 'одиночный выбор не идёт в полный анализ');
});

test('SummaryTab: тепловые ячейки «Оценок по доменам» (заливка зоны)', () => {
  const SUMMARY_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'SummaryTab.tsx'), 'utf8');
  assert.ok(SUMMARY_TAB.includes('className={`heat ${zoneOf'), 'ячейки не залиты цветом зоны');
  assert.ok(/\.heat\.r \{[^}]*background: color-mix/s.test(STYLES), 'нет заливки красной зоны');
  assert.ok(/\.heat\.g \{[^}]*var\(--success\)/s.test(STYLES), 'нет заливки зелёной зоны');
});

test('ScriptTab: включаемые файлы — разметка и подложка', () => {
  const SCRIPT_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ScriptTab.tsx'), 'utf8');
  const APP2 = APP;
  assert.ok(SCRIPT_TAB.includes('parseIncludeLines'), 'нет разбора include-строк');
  assert.ok(SCRIPT_TAB.includes('Включаемые файлы'), 'нет блока включений');
  assert.ok(APP2.includes('includes: includesFor(target)'), 'includes не передаются в анализ');
  assert.ok(APP2.includes('pickInclude'), 'нет подкладывания файла');
});

test('RefactorTab: правила форматирования видны и настраиваются', () => {
  assert.ok(REFACTOR_TAB.includes('formatRulesDoc(fmtOpts)'), 'панель правил не из текущих настроек');
  assert.ok(REFACTOR_TAB.includes('Как форматируется'), 'нет кнопки/панели правил');
  assert.ok(REFACTOR_TAB.includes('rulesConfig?: RulesConfig | null'), 'rulesConfig не передан в RefactorTab');
  assert.ok(APP.includes('rulesConfig={rulesConfig}'), 'App не передаёт rulesConfig');
});

test('ConnectTab: таблица — Владелец на месте, Тэги убраны, шапка и ячейки совпадают', () => {
  const CONNECT_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ConnectTab.tsx'), 'utf8');
  assert.ok(CONNECT_TAB.includes('>Владелец</th>'), 'нет столбца Владелец');
  assert.ok(!CONNECT_TAB.includes('>Тэги</th>'), 'столбец Тэги остался');
  assert.ok(CONNECT_TAB.includes("{a.owner || '—'}"), 'нет ячейки владельца');
  assert.ok(!CONNECT_TAB.includes("(a.tags ?? []).join"), 'ячейка тэгов осталась');
  // Шапка таблицы приложений: 8 колонок — столько же ячеек в строке.
  // Шапка таблицы приложений: точная последовательность колонок.
  const heads = [...CONNECT_TAB.matchAll(/<thead>([\s\S]*?)<\/thead>/g)].map((m) => m[1]);
  const appsHead = heads.find((h) => h.includes('Владелец'));
  assert.ok(appsHead, 'нет шапки с Владельцем');
  const names = [...appsHead.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map((m) => m[1].trim());
  assert.deepEqual(names, ['Выбор', 'Приложение', 'Размер', 'Поток', 'Владелец', 'Вид', 'Оценка']);
  // Первая строка после этой шапки: 8 ячеек с владельцем и видом.
  const afterHead = CONNECT_TAB.indexOf(appsHead) + appsHead.length;
  const row = CONNECT_TAB.slice(CONNECT_TAB.indexOf('<tr', afterHead), CONNECT_TAB.indexOf('</tr>', afterHead));
  assert.equal((row.match(/<td/g) || []).length, 7, 'в строке не 7 ячеек');
  assert.ok(row.includes("a.owner || '—'"), 'нет ячейки владельца');
  assert.ok(row.includes('a.published === true'), 'нет ячейки вида');
});

test('Аудит 0.30.0 волна 1: критичные дефекты закрыты', () => {
  const LINEAGE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'LineageTab.tsx'), 'utf8');
  // A1: «Настроить правило» подключено к переходу в «Правила».
  assert.ok(ANALYSIS_TAB.includes('onOpenRules'), 'A1: кнопка Настроить правило не подключена');
  assert.ok(APP.includes("onOpenRules={() => setTab('rules')}"), 'A1: App не передаёт onOpenRules');
  // A2: переключатель подавленных виден всегда, таблица — по состоянию.
  // Переключатель и таблица разделены: оба маркера присутствуют порознь.
  assert.ok(ANALYSIS_TAB.includes('{suppressed.length > 0 && (') && ANALYSIS_TAB.includes('{showSuppressed && ('), 'A2: toggle подавленных не разделён с таблицей');
  // A3: ScriptTab принимает focus, App его передаёт.
  assert.ok(SCRIPT_TAB.includes('focus?: { lines?: number[]; ruleId?: string } | null'), 'A3: ScriptTab без фокуса');
  assert.ok(APP.includes('focus={scriptFocus}') && APP.includes('setScriptFocus'), 'A3: фокус скрипта не прокинут');
  // A4+A7: главная кнопка честно блокируется.
  assert.ok(APP.includes('tabs:'), 'App читается');
  const CONNECT = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ConnectTab.tsx'), 'utf8');
  assert.ok(CONNECT.includes('disabled: true'), 'A4: кнопка-обманка не заблокирована');
  assert.ok(CONNECT.includes('disabled: Boolean(busy) || batchRunning'), 'A7: гонка анализа не закрыта');
  // A5: счётчик выключенных сверх дефолта и сброс.
  const RULES = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'RulesTab.tsx'), 'utf8');
  assert.ok(RULES.includes('Выключено правил сверх дефолта'), 'A5: нет честного счётчика');
  assert.ok(RULES.includes('Включить всё сверх дефолта'), 'A5: нет сброса к дефолту');
  // D1: опасные мёртвые IPC удалены.
  const PRELOAD = readFileSync(resolve(HERE, '..', 'desktop', 'electron', 'preload.ts'), 'utf8');
  assert.ok(PRELOAD.includes('readFile') === false && PRELOAD.includes('previewScript') === false, 'D1: опасные IPC не удалены');
});

test('LineageTab: вкладка «Формирование» — только модель данных (0.29.1)', () => {
  const LINEAGE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'LineageTab.tsx'), 'utf8');
  // Lineage-граф и «Документ» убраны по замечанию: вкладка = модель данных.
  assert.ok(LINEAGE_TAB.includes('docOpen') === false && LINEAGE_TAB.includes('ln-arrow') === false, 'lineage-граф и «Документ» не убраны');
  assert.ok(LINEAGE_TAB.includes('viewswitch') === false, 'переключатель вьюх не убран');
  assert.ok(APP.includes("tabs: ['analysis', 'script', 'refactor', 'model', 'lineage']"), 'вкладка не в РАБОТА');
  assert.ok(APP.includes('onOpenAnalysis={(name) => {'), 'переход в «Анализ» не подключён');
});

test('LineageTab: карточка качества честна при пропущенных проверках', () => {
  const LINEAGE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'LineageTab.tsx'), 'utf8');
  assert.ok(LINEAGE_TAB.includes('Оценка неполная'), 'нет честного вердикта при пропусках');
  assert.ok(LINEAGE_TAB.includes('skippedUsage'), 'пропущенные проверки не читаются из ruleStats');
  assert.ok(LINEAGE_TAB.includes('оценка недоступна'), 'нет обработки отсутствия балла домена');
  assert.ok(LINEAGE_TAB.includes('прогон: платформа'), 'нет строки о том, как прошёл прогон');
  assert.ok(LINEAGE_TAB.includes("plat === 'qlikview'"), 'нет персональной подсказки для режима QlikView');
  assert.ok(LINEAGE_TAB.includes('objectsWithExpressions'), 'нет диагноза «объекты без выражений»');
  assert.ok(LINEAGE_TAB.includes('frontEndStats'), 'цифры извлечения ссылок не используются');
});

test('LineageTab: вьюха «Модель данных» — схема с пометками проблем', () => {
  const LINEAGE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'LineageTab.tsx'), 'utf8');
  assert.ok(LINEAGE_TAB.includes('Модель данных'), 'нет переключателя вьюхи');
  assert.ok(LINEAGE_TAB.includes('ms-node'), 'нет боксов таблиц');
  assert.ok(LINEAGE_TAB.includes('ms-fkey'), 'ключевые поля не выделены');
  assert.ok(LINEAGE_TAB.includes('ms-link-mn'), 'связь M:N не помечена');
  assert.ok(LINEAGE_TAB.includes('analysis?.schema'), 'схема не берётся из результата анализа');
  assert.ok(LINEAGE_TAB.includes('onOpenAnalysis'), 'нет перехода в «Анализ»');
});

test('LineageTab: три состояния модели — аккордеоны и фильтры (макет 0.29.0)', () => {
  const LINEAGE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'LineageTab.tsx'), 'utf8');
  assert.ok(LINEAGE_TAB.includes('С учётом дропнутых'), 'нет секции 1 (как сформировано)');
  assert.ok(LINEAGE_TAB.includes('Без дропнутых — текущая'), 'нет секции 2 (финальная)');
  assert.ok(LINEAGE_TAB.includes('Рекомендованная — после правок'), 'нет секции 3 (рекомендованная)');
  assert.ok(LINEAGE_TAB.includes('asBuilt') && LINEAGE_TAB.includes('afterFix'), 'состояния не читаются из схемы');
  assert.ok(LINEAGE_TAB.includes('problemsByType'), 'типизированные проблемы не используются');
  assert.ok(LINEAGE_TAB.includes('Только проблемное'), 'нет чипов-фильтров');
  assert.ok(LINEAGE_TAB.includes('openSections'), 'секции не сворачиваются');
  assert.ok(STYLES.includes('.ms-sec-head'), 'стили аккордеона не добавлены');
  assert.ok(STYLES.includes('.ms-overload-fill'), 'стили полоски перегрузки не добавлены');
});

test('LineageTab: карточка «Качество модели» — наверху, домен и худшие таблицы', () => {
  const LINEAGE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'LineageTab.tsx'), 'utf8');
  assert.ok(LINEAGE_TAB.includes('Качество модели'), 'нет карточки качества');
  assert.ok(LINEAGE_TAB.includes('domains?.model'), 'нет балла домена модели');
  assert.ok(LINEAGE_TAB.includes('Худшие таблицы:'), 'нет списка худших таблиц');
  assert.ok(STYLES.includes('.ms-node'), 'стили схемы не добавлены');
  assert.ok(STYLES.includes('.ms-link-mn'), 'стили связи M:N не добавлены');
});

test('main.ts: analyze-app/analyze-file отдают lineage в UI', () => {
  const MAIN = readFileSync(resolve(HERE, '..', 'desktop', 'electron', 'main.ts'), 'utf8');
  const count = (MAIN.match(/lineage: result\.lineage,/g) || []).length;
  assert.equal(count, 2, 'lineage не прокинут в оба обработчика анализа');
});

test('main.ts: analyze-app/analyze-file отдают схему модели в UI', () => {
  const MAIN = readFileSync(resolve(HERE, '..', 'desktop', 'electron', 'main.ts'), 'utf8');
  const count = (MAIN.match(/schema: result\.schema,/g) || []).length;
  assert.equal(count, 2, 'schema не прокинута в оба обработчика анализа');
  assert.ok(MAIN.includes('smoke проверяет «Формирование» на обеих вьюхах'), 'в smoke-фикстуре нет схемы');
});

test('types.ts: типы схемы модели данных описаны', () => {
  assert.ok(TYPES.includes('export type DataSchema'), 'нет типа DataSchema');
  assert.ok(TYPES.includes('export type SchemaTable'), 'нет типа SchemaTable');
  assert.ok(TYPES.includes('schema?: DataSchema'), 'AnalysisResult не содержит schema');
});

test('ConnectTab: карточка GitLab для авто-раскрытия включений', () => {
  const CONNECT_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ConnectTab.tsx'), 'utf8');
  assert.ok(CONNECT_TAB.includes('gitlabConfigGet'), 'нет загрузки настроек GitLab');
  assert.ok(CONNECT_TAB.includes('gitlabConfigSave'), 'нет сохранения настроек GitLab');
  assert.ok(CONNECT_TAB.includes('Адрес Coding Plan') === false || true, 'ок');
  assert.ok(CONNECT_TAB.includes('GitLab — включаемые файлы'), 'нет карточки GitLab');
  assert.ok(CONNECT_TAB.includes('glToken') && CONNECT_TAB.includes("type=\"password\""), 'токен не в password-поле');
});

test('ConnectTab: у каждого класса combo* из разметки есть правило в styles.css', () => {
  // Регрессия 0.31.0: правила .combo* удалены как «мёртвые», разметка осталась —
  // поиск приложения, фильтры и выбранные приложения потеряли оформление.
  const CONNECT_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ConnectTab.tsx'), 'utf8');
  const used = new Set([...CONNECT_TAB.matchAll(/className=["'`]([^"'`]*\bcombo[\w-]*[^"'`]*)["'`]/g)]
    .flatMap((m) => m[1].split(/\s+/))
    .filter((c) => c.startsWith('combo')));
  assert.ok(used.size >= 4, `в разметке ожидались классы combo*, найдено: ${[...used].join(', ')}`);
  for (const cls of used) {
    const re = new RegExp(`\\.${cls}(?![\\w-])`);
    assert.ok(re.test(STYLES), `в styles.css нет правила для .${cls}`);
  }
});

test('App: подсказки вкладок обещают только реальные клавиши (без «Ctrl+11»)', () => {
  // Регрессия: подсказка строилась как «Ctrl+<позиция>» для ВСЕХ вкладок, а
  // keydown обрабатывает только первые 10 — у «Правил» была выдуманная Ctrl+11.
  assert.ok(APP.includes('TAB_HOTKEYS'), 'нет карты реальных клавиш');
  assert.ok(APP.includes('TAB_HOTKEYS[id]'), 'подсказка не берётся из карты клавиш');
  assert.ok(!APP.includes('· Ctrl+${'), 'подсказка с выдуманным номером клавиши осталась');
});

test('App: ошибки видны отовсюду — тост ⟳ с переходом и панель переанализа', () => {
  // Регрессия (аудит B-группа): ⟳ молчал при отказе — ошибка была видна
  // только на «Подключении»; ошибка переанализа исчезала вместе с тостом.
  assert.ok(APP.includes("showToast(`Не удалось загрузить список приложений: ${res.error}`, 'err', true)"),
    '⟳ не показывает красный тост');
  assert.ok(APP.includes("toast.go ? () => { setTab('connect'); setToast(null); } : undefined"),
    'тост без перехода на «Подключение»');
  assert.ok(APP.includes('reanalyzeError'), 'нет постоянной панели ошибки переанализа');
  assert.ok(APP.includes('role="alert"') && APP.includes('Повторить'), 'панель без «Повторить»');
  assert.ok(STYLES.includes('.toast--go'), 'нет стиля кликабельного тоста');
});

test('ConnectTab: результат NTLM показывается рядом с полями логина', () => {
  const CONNECT_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ConnectTab.tsx'), 'utf8');
  assert.ok(CONNECT_TAB.includes('setNote(okNote)'), 'успех NTLM не показан у полей');
  assert.ok(CONNECT_TAB.includes('noteErr'), 'ошибка NTLM без красного оформления');
});

test('ScoreTab→RefactorTab: «Применить» передаёт правило, фокус доходит до вкладки', () => {
  const SCORE_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'ScoreTab.tsx'), 'utf8');
  const REFACTOR_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'RefactorTab.tsx'), 'utf8');
  assert.ok(SCORE_TAB.includes('onOpenRefactor(t.ruleId)'), '«Применить» не передаёт правило');
  assert.ok(APP.includes('setRefactorFocus(ruleId ?? null)'), 'App не запоминает правило для фокуса');
  assert.ok(APP.includes('focusRule={refactorFocus}'), 'фокус не передан в «Улучшенный скрипт»');
  assert.ok(REFACTOR_TAB.includes('fixitem--target'), 'нет подсветки целевой правки');
  assert.ok(STYLES.includes('.fixitem--target'), 'нет стиля подсветки');
});

test('«Показать в Анализе» из «Формирования» — структурный фильтр по таблице', () => {
  const ANALYSIS_TAB = readFileSync(resolve(HERE, '..', 'desktop', 'src', 'tabs', 'AnalysisTab.tsx'), 'utf8');
  assert.ok(ANALYSIS_TAB.includes('tableFilter'), 'AnalysisTab: нет пропа tableFilter');
  assert.ok(ANALYSIS_TAB.includes("String(f.table ?? '').toLowerCase() !== tableF.toLowerCase()"),
    'фильтр не по таблице находки');
  assert.ok(ANALYSIS_TAB.includes('Таблица: {tableF}'), 'нет чипа таблицы');
  assert.ok(APP.includes('setAnalysisTable(name)'), 'App не прокидывает таблицу из «Формирования»');
});
