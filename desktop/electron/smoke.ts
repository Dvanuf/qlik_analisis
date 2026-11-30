/**
 * Smoke-проверка релиза (QA_SMOKE=1): кликает вкладки на реальном окне,
 * проверяет DOM и поведение, пишет скриншоты в out/ (или userData).
 * Вынесен из main.ts (0.41.0): main — регистрация IPC, smoke — отдельная
 * обязанность. При провале — код выхода 1 (app.exit).
 */
import { app, dialog } from 'electron';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserWindow } from 'electron';
import { analyze } from '../../src/analyzer.js';
import { resolveAi } from '../../src/config.js';
import { ALL_RULES, CATEGORIES } from '../../src/rules/index.js';
import { providerChain, PROVIDERS } from '../../src/ai/index.js';

export async function runSmokeCheck(win: BrowserWindow | null): Promise<void> {
  if (!win) return; // параметр win
  if (!win) return;
  // Ошибки рендера: падение любой вкладки делает окно пустым — фиксируем.
  const consoleErrors: string[] = [];
  let smokeFailed = false;
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) consoleErrors.push(message.slice(0, 300));
  });
  win.webContents.once('did-finish-load', () => {
    void (async () => {
      try {
        await new Promise((r) => setTimeout(r, 1500));

        // Открываем вкладку «Правила» — там каталог с описаниями и рекомендациями.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Правила') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 900));

        const catalog = await win.webContents.executeJavaScript(`
          (function () {
            var table = document.querySelector('table.rules');
            if (!table) return JSON.stringify({ rows: 0, heads: [], externalLinks: 0 });
            return JSON.stringify({
              rows: table.querySelectorAll('tbody tr').length,
              heads: Array.prototype.slice.call(table.querySelectorAll('thead th'))
                .map(function (t) { return t.textContent.trim(); }),
              externalLinks: table.querySelectorAll('a[href^="http"]').length,
              domainColumn: Array.prototype.slice.call(table.querySelectorAll('thead th'))
                .some(function (t) { return t.textContent.trim() === 'Домен'; })
            });
          })()
        `);

        // Вкладка «Каталог функций»: записи с сигнатурами и кодом.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Каталог функций') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 700));
        const library = await win.webContents.executeJavaScript(`
          (function () {
            var cards = document.querySelectorAll('.card');
            return JSON.stringify({
              cards: cards.length,
              signatures: document.querySelectorAll('code').length,
              hasSearch: document.querySelectorAll('input[type="search"]').length
            });
          })()
        `);

        // Вкладка «Подключение»: пошаговый сценарий и главная кнопка.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Подключение') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 600));
        const connect = await win.webContents.executeJavaScript(`
          (function () {
            // Блок репозитория QRS лежит в разделе «Дополнительно» —
            // раскрываем, чтобы проверить, что он рисуется.
            var adv = document.querySelector('details.advanced');
            if (adv && !adv.open) {
              adv.open = true;
              adv.dispatchEvent(new Event('toggle'));
            }
            return JSON.stringify({
              steps: document.querySelectorAll('.wizard .step').length,
              current: document.querySelectorAll('.wizard .step.current').length,
              stepDescs: document.querySelectorAll('.wizard .step .tx i').length,
              mainButtons: document.querySelectorAll('.actions button.primary').length,
              zoomButtons: document.querySelectorAll('.zoomer button').length,
              qrsBlock: document.querySelectorAll('.ai-settings').length,
              qrsInputs: document.querySelectorAll('.ai-settings .form input').length
            });
          })()
        `);
        const connectParsed = JSON.parse(String(connect)) as {
          steps?: number; current?: number; stepDescs?: number;
          mainButtons?: number; zoomButtons?: number;
          qrsBlock?: number; qrsInputs?: number;
        };
        // Блок репозитория QRS должен быть на месте: без него нет доступа
        // к неопубликованным приложениям.
        if (!connectParsed.qrsBlock) {
          throw new Error('Блок настроек репозитория QRS не отрисовался');
        }
        if (!connectParsed.qrsInputs) {
          throw new Error('В блоке репозитория QRS нет полей ввода');
        }
        // Аудит B-группа: дубли кнопок и выдуманные числа. Без сессии у входа
        // в хаб одна точка (главная кнопка), «Войти заново» не показывается;
        // «49 правил» заменено честной формулировкой.
        const connectDupes = await win.webContents.executeJavaScript(`
          (function () {
            var texts = Array.prototype.map.call(document.querySelectorAll('button'), function (b) { return b.textContent || ''; });
            return JSON.stringify({
              signin: texts.filter(function (t) { return t.indexOf('Войти в хаб') === 0; }).length,
              again: texts.filter(function (t) { return t === 'Войти заново'; }).length,
              analyzeSelected: texts.filter(function (t) { return t.indexOf('Анализировать выбранные') === 0; }).length,
              fake49: document.body.textContent.indexOf('49 правил') !== -1,
              steps: document.querySelectorAll('.wizard .step').length,
              current: (document.querySelector('.wizard .step.current') || {}).textContent || ''
            });
          })()
        `);
        const dupesParsed = JSON.parse(String(connectDupes)) as {
          signin: number; again: number; analyzeSelected: number; fake49: boolean; steps: number; current: string;
        };
        // Ровно одна точка входа в хаб: до входа — главная кнопка,
        // после — «Войти заново» в «Дополнительно».
        if (dupesParsed.signin + dupesParsed.again !== 1) {
          throw new Error(`Точки входа в хаб: «Войти в хаб» ${dupesParsed.signin}, «Войти заново» ${dupesParsed.again} (ожидалась одна)`);
        }
        if (dupesParsed.analyzeSelected > 0) {
          throw new Error(`«Анализировать выбранные» без выбора: ${dupesParsed.analyzeSelected}`);
        }
        if (dupesParsed.fake49) {
          throw new Error('Выдуманное «49 правил» показывается без каталога правил');
        }
        if (dupesParsed.steps !== 4) {
          throw new Error(`Мастер состоит из ${dupesParsed.steps} шагов вместо 4`);
        }
        // Без загруженного списка мастер дальше шага 2 уйти не может.
        const stepOk = dupesParsed.current.includes('Войти в хаб') || dupesParsed.current.includes('Загрузить список');
        if (!stepOk) {
          throw new Error(`Мастер ушёл вперёд без списка приложений: ${dupesParsed.current.slice(0, 60)}`);
        }


        // Вкладка «Анализ»: поиск по выражению и сворачиваемые правки.
        // Сначала запускаем анализ файла-скрипта — иначе вкладка пустая.
        // В упакованном приложении Resources/app.asar доступен только для
        // чтения — тестовый скрипт пишем в каталог пользователя.
        const sampleScript = app.isPackaged
          ? resolve(app.getPath('temp'), 'qa-smoke-script.qvs')
          : resolve(app.getAppPath(), '../out/smoke-script.qvs');
        try {
          writeFileSync(sampleScript, [
            '// Раздел загрузки',
            // Нераскрытое включение: «Формирование» должно предупредить о нём.
            '$(must_include=lib://Data/vars.qvs);',
            'Customers:',
            'LOAD',
            '  ID,',
            '  Name,',
            '  Comment',
            'FROM \'lib://Data/Customers.qvd\';',
            '',
            'Orders:',
            'LOAD',
            '  ID,',
            '  OrderNo,',
            '  Amount',
            'FROM \'lib://Data/Orders.qvd\';',
            '',
          ].join('\n'), 'utf8');
          // Диалог выбора файла подменяем: в smoke-режиме он не нужен.
          const realDialog = dialog.showOpenDialog;
          dialog.showOpenDialog = (async () => ({
            canceled: false, filePaths: [sampleScript],
          })) as typeof dialog.showOpenDialog;
          await win.webContents.executeJavaScript(`
            (function () {
              var btn = Array.prototype.slice.call(document.querySelectorAll('button'))
                .filter(function (b) { return b.textContent.indexOf('Анализ файла') === 0; })[0];
              if (btn) btn.click();
              return true;
            })()
          `);
          // Анализ файла нужно дождаться: иначе вкладка «Анализ» ещё пуста.
          await new Promise((r) => setTimeout(r, 5000));
          dialog.showOpenDialog = realDialog;
        } catch (err) {
          console.error('SMOKE: анализ файла не выполнен', err);
        }
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Анализ') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 900));
        const analysis = await win.webContents.executeJavaScript(`
          (function () {
            var heads = Array.prototype.slice.call(document.querySelectorAll('h3'))
              .map(function (h) { return h.textContent.trim(); });
            return JSON.stringify({
              heads: heads,
              hasExprSearch: heads.some(function (h) { return h.indexOf('Поиск по выражению') === 0; }),
              hasFixes: heads.some(function (h) { return h.indexOf('Предлагаемые правки') === 0; }),
              // Метрики, домены и чек-лист — новая структура вкладки «Анализ».
              kpis: document.querySelectorAll('.kpis .kpi').length,
              domains: document.querySelectorAll('.doms .dom').length,
              checks: document.querySelectorAll('.cl .rules li').length,
              patternRows: document.querySelectorAll('table.rq tr.pat').length,
              ruleRows: document.querySelectorAll('table.rq tr.rule').length,
              foldButton: document.querySelectorAll('button.link[aria-expanded]').length,
              foldLabel: (document.querySelector('button.link[aria-expanded]') || {}).textContent || ''
            });
          })()
        `);

        // «Показать в скрипте» из «Анализа»: переход, подсветка, прокрутка (0.41.0).
        const showInScript = await win.webContents.executeJavaScript(`
          (function () {
            return new Promise(function (resolve) {
              var btn = Array.prototype.slice.call(document.querySelectorAll('button'))
                .filter(function (b) { return b.textContent.indexOf('показать в скрипте') !== -1; })[0];
              if (!btn) { resolve(JSON.stringify({ skipped: true })); return; }
              var code = document.querySelector('.codeview');
              var before = code ? code.scrollTop : -1;
              btn.click();
              setTimeout(function () {
                var active = document.querySelector('.nav-item.is-active .nav-item__label');
                var cv = document.querySelector('.codeview');
                resolve(JSON.stringify({
                  skipped: false,
                  active: active ? active.textContent : '',
                  hits: document.querySelectorAll('.codeview .l.hit').length,
                  scrolled: cv ? cv.scrollTop !== before || before > 0 : false,
                }));
              }, 700);
            });
          })()
        `);
        const sisParsed = JSON.parse(String(showInScript)) as { skipped?: boolean; active?: string; hits?: number; scrolled?: boolean };
        if (!sisParsed.skipped) {
          if (!String(sisParsed.active).includes('Скрипт')) {
            throw new Error(`«Показать в скрипте» не открыло «Скрипт загрузки»: ${sisParsed.active}`);
          }
          if (!sisParsed.hits || !sisParsed.scrolled) {
            throw new Error(`«Показать в скрипте» без подсветки/прокрутки: hits ${sisParsed.hits}, scrolled ${sisParsed.scrolled}`);
          }
        }

        // «Настроить правило» из раскрытого паттерна — переход на «Правила».
        const toRules = await win.webContents.executeJavaScript(`
          (function () {
            return new Promise(function (resolve) {
              var back = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
                .filter(function (b) { return b.textContent.indexOf('Анализ') === 0; })[0];
              if (back) back.click();
              setTimeout(function () {
                var pat = document.querySelector('table.rq tr.pat');
                if (!pat) { resolve(JSON.stringify({ skipped: true })); return; }
                pat.click();
                setTimeout(function () {
                  var btn = Array.prototype.slice.call(document.querySelectorAll('button'))
                    .filter(function (b) { return b.textContent === 'Настроить правило'; })[0];
                  if (!btn) { resolve(JSON.stringify({ skipped: true, patOpened: false })); return; }
                  btn.click();
                  setTimeout(function () {
                    var active = document.querySelector('.nav-item.is-active .nav-item__label');
                    resolve(JSON.stringify({ skipped: false, active: active ? active.textContent : '' }));
                  }, 500);
                }, 500);
              }, 400);
            });
          })()
        `);
        const rulesParsed = JSON.parse(String(toRules)) as { skipped?: boolean; active?: string };
        if (!rulesParsed.skipped && !String(rulesParsed.active).includes('Правила')) {
          throw new Error(`«Настроить правило» не открыло «Правила»: ${rulesParsed.active}`);
        }

        // Загружаем полный анализ (smoke-перехват) и открываем «Оценку».
        await win.webContents.executeJavaScript(`
          (function () {
            return window.qa.analyzeApp({
              url: 'wss://smoke.invalid/app/smoke-fixture', appId: 'smoke-fixture', platform: 'qlik-sense',
            }).then(function (r) { return JSON.stringify({ ok: true, score: r.summary && r.summary.score }); })
              .catch(function (e) { return JSON.stringify({ ok: false, error: String(e) }); });
          })()
        `);
        await new Promise((r) => setTimeout(r, 600));

        // Вкладка «Оценка»: аналитическая карточка на реальном анализе.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Оценка') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 700));
        const scoreTab = await win.webContents.executeJavaScript(`
          (function () {
            return JSON.stringify({
              tiles: document.querySelectorAll('.scoretiles .tile').length,
              comp: document.querySelectorAll('.comp-track i').length,
              domRows: document.querySelectorAll('table.findings tbody tr').length,
              tail: document.querySelectorAll('.tailcard .trow').length,
              heroHead: ((document.querySelector('.scorehero .verdict') || {}).textContent || '').slice(0, 80),
              // Домен без выполненных проверок — «Не проверено» и «—», а не  «100 · Отлично».
              domTexts: Array.prototype.map.call(
                document.querySelectorAll('table.findings tbody tr'),
                function (tr) { return tr.textContent; }
              )
            });
          })()
        `);
        const scoreParsed = JSON.parse(String(scoreTab)) as { tiles: number; comp: number; heroHead: string; domTexts: string[] };
        if (!scoreParsed.tiles || !scoreParsed.heroHead) {
          throw new Error(`Вкладка «Оценка» не отрисовалась: ${String(scoreTab)}; ошибки консоли: ${consoleErrors.join(' | ').slice(0, 800)}`);
        }
        // В анализе файла домен «Подключения» не проверяется ни одной проверкой.
        const uncheckedRows = scoreParsed.domTexts.filter((t) => t.toLowerCase().indexOf('не проверено') !== -1);
        if (uncheckedRows.length === 0) {
          throw new Error('Домен без выполненных проверок не показан как «Не проверено»');
        }
        for (const t of uncheckedRows) {
          if (t.indexOf('100') !== -1) {
            throw new Error(`Непроверенный домен показан с баллом 100: ${t.slice(0, 120)}`);
          }
        }

        // Горячие клавиши вкладок: Ctrl+2 и Ctrl+0 реально переключают вкладку
        // (аудит B-группа: подсказки обещали клавиши, которых нет).
        const hotkeys = await win.webContents.executeJavaScript(`
          (function () {
            return new Promise(function (resolve) {
              var press = function (code) {
                document.body.dispatchEvent(new KeyboardEvent('keydown', { code: code, ctrlKey: true, bubbles: true, cancelable: true }));
              };
              var active = function () {
                var el = document.querySelector('.nav-item.is-active .nav-item__label');
                return el ? el.textContent : '';
              };
              var out = { before: active() };
              press('Digit2');
              setTimeout(function () {
                out.after2 = active();
                press('Digit0');
                setTimeout(function () {
                  out.after0 = active();
                  // Подсказка не обещает клавиши, которых нет («Ctrl+11» и т.п.).
                  var tips = Array.prototype.map.call(document.querySelectorAll('.menu .nav-item'), function (b) { return b.getAttribute('title') || ''; });
                  out.tips = tips.filter(function (t) { return /Ctrl\+\d\d/.test(t); }).length;
                  resolve(JSON.stringify(out));
                }, 150);
              }, 150);
            });
          })()
        `);
        const hotkeysParsed = JSON.parse(String(hotkeys)) as { before: string; after2: string; after0: string; tips: number };
        if (!hotkeysParsed.after2.includes('Сводный') || !hotkeysParsed.after0.includes('Подключение')) {
          throw new Error(`Горячие клавиши вкладок не работают: было «${hotkeysParsed.before}», после Ctrl+2 — «${hotkeysParsed.after2}», после Ctrl+0 — «${hotkeysParsed.after0}»`);
        }
        if (hotkeysParsed.tips > 0) {
          throw new Error(`Подсказки с несуществующими клавишами (Ctrl+11…): ${hotkeysParsed.tips}`);
        }

        // «Применить» из «Оценки» (если есть правка с fix): вкладка
        // «Улучшенный скрипт» открылась, целевая правка подсвечена.
        const applyClick = await win.webContents.executeJavaScript(`
          (function () {
            return new Promise(function (resolve) {
              var btns = Array.prototype.filter.call(document.querySelectorAll('button'), function (b) { return b.textContent === 'Применить'; });
              if (!btns.length) { resolve(JSON.stringify({ skipped: true })); return; }
              btns[0].click();
              setTimeout(function () {
                var active = document.querySelector('.nav-item.is-active .nav-item__label');
                resolve(JSON.stringify({
                  skipped: false,
                  active: active ? active.textContent : '',
                  target: !!document.querySelector('.fixitem--target'),
                }));
              }, 400);
            });
          })()
        `);
        const applyParsed = JSON.parse(String(applyClick)) as { skipped?: boolean; active?: string; target?: boolean };
        if (!applyParsed.skipped) {
          if (!String(applyParsed.active).includes('Улучшенный')) {
            throw new Error(`«Применить» не открыло «Улучшенный скрипт»: активна «${applyParsed.active}»`);
          }
          if (!applyParsed.target) {
            throw new Error('«Применить» не подсветило правку в перечне');
          }
        }

        const scoreShotDir = app.isPackaged
          ? resolve(app.getPath('userData'), 'qa-smoke')
          : resolve(app.getAppPath(), 'out');
        if (!existsSync(scoreShotDir)) mkdirSync(scoreShotDir, { recursive: true });
        writeFileSync(resolve(scoreShotDir, 'smoke-score.png'), (await win.webContents.capturePage()).toPNG());

        // Вкладка «Скрипт загрузки»: строки с номерами и находки.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Скрипт загрузки') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 600));
        const script = await win.webContents.executeJavaScript(`
          (function () {
            var de = document.documentElement;
            var code = document.querySelector('.codeview');
            var card = code ? code.closest('.card') : null;
            // Проба длинной неразрывной строки: она не должна выводить окно за пределы.
            var probe = null;
            if (code) {
              probe = document.createElement('div');
              probe.className = 'l';
              probe.innerHTML = '<span class="n">999</span><span class="c"></span>';
              probe.querySelector('.c').textContent = new Array(402).join('X');
              code.appendChild(probe);
            }
            var overflowProbe = de.scrollWidth - de.clientWidth;
            if (probe && probe.parentNode) probe.parentNode.removeChild(probe);
            // Навигация к строке (поиск, находка, «перейти к строке») идёт по id «sl-N»
            // (0.36.0: общий рендер потерял id — переходы молча перестали работать).
            var last = code ? code.querySelector('.codeview > .l:last-child') : null;
            var lineIdOk = false;
            var lineInView = false;
            if (code && last) {
              var target = document.getElementById('sl-' + last.querySelector('.n').textContent);
              lineIdOk = !!target;
              if (target) {
                target.scrollIntoView({ block: 'center' });
                var cr = code.getBoundingClientRect();
                var tr = target.getBoundingClientRect();
                lineInView = tr.top >= cr.top - 1 && tr.bottom <= cr.bottom + 1;
              }
            }
            return JSON.stringify({
              lines: document.querySelectorAll('.codeview .l').length,
              lineIdOk: lineIdOk,
              lineInView: lineInView,
              findings: document.querySelectorAll('.srclist li').length,
              jumpField: document.querySelectorAll('.lnjump input').length,
              // Горизонтальное переполнение окна — регрессия вёрстки вкладки «Скрипт загрузки».
              overflowX: de.scrollWidth - de.clientWidth,
              overflowProbe: overflowProbe,
              codeWidth: code ? code.offsetWidth : 0,
              cardWidth: card ? card.offsetWidth : 0
            });
          })()
        `);

        // Сверка с репозиторием: одна сворачиваемая карточка НАД скриптом (0.40.0).
        const syncCard = await win.webContents.executeJavaScript(`
          (function () {
            return new Promise(function (resolve) {
              var heads = Array.prototype.filter.call(document.querySelectorAll('.card b'), function (b) { return b.textContent === 'Сверка с репозиторием'; });
              var card = heads.length ? heads[0].closest('.card') : null;
              if (!card) { resolve(JSON.stringify({ found: false })); return; }
              var scriptCard = (document.querySelector('.codeview') || {}).closest ? document.querySelector('.codeview').closest('.card') : null;
              var above = scriptCard ? !!(scriptCard.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_PRECEDING) : false;
              // Раскрываем и переключаем провайдера на GitHub.
              var toggle = card.querySelector('button[aria-expanded]');
              if (toggle) toggle.click();
              setTimeout(function () {
                var chips = Array.prototype.filter.call(card.querySelectorAll('button.chip'), function (c) { return c.textContent === 'GitHub'; });
                if (chips.length) chips[0].click();
                setTimeout(function () {
                  resolve(JSON.stringify({
                    found: true,
                    above: above,
                    open: !!card.querySelector('button[aria-expanded][aria-expanded="true"]'),
                    ghInputs: Array.prototype.filter.call(card.querySelectorAll('input'), function (i) { return ['GitHub owner', 'GitHub repo', 'Токен GitHub'].indexOf(i.getAttribute('aria-label')) !== -1; }).length,
                    checkBtn: Array.prototype.some.call(card.querySelectorAll('button'), function (b) { return b.textContent === 'Сверить'; }),
                    pathBtn: Array.prototype.some.call(card.querySelectorAll('button'), function (b) { return b.textContent === 'Указать путь…'; }),
                  }));
                }, 250);
              }, 250);
            });
          })()
        `);
        const syncParsed = JSON.parse(String(syncCard)) as {
          found?: boolean; above?: boolean; open?: boolean; ghInputs?: number; checkBtn?: boolean; pathBtn?: boolean;
        };
        if (!syncParsed.found) {
          const dbg = await win.webContents.executeJavaScript(`
            (function () {
              var active = document.querySelector('.nav-item.is-active .nav-item__label');
              var bs = Array.prototype.slice.call(document.querySelectorAll('.card b')).slice(0, 20).map(function (b) { return b.textContent; });
              return JSON.stringify({ active: active ? active.textContent : '', bs: bs });
            })()
          `);
          throw new Error(`Карточка «Сверка с репозиторием» не отрисовалась на «Скрипте загрузки»; DOM: ${dbg.slice(0, 400)}`);
        }
        if (!syncParsed.above) {
          throw new Error('Карточка сверки не выше скрипта');
        }
        if (!syncParsed.open || !syncParsed.checkBtn || !syncParsed.pathBtn || (syncParsed.ghInputs ?? 0) < 3) {
          throw new Error(`Карточка сверки не раскрывается с формой: ${String(syncCard).slice(0, 200)}`);
        }
        // Вкладка «Модель данных»: разделы модели и поиск по ним.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Модель данных') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 600));
        const model = await win.webContents.executeJavaScript(`
          (function () {
            return JSON.stringify({
              chips: document.querySelectorAll('.toolbar .chip').length,
              rows: document.querySelectorAll('table.rules tbody tr').length,
              hasSearch: document.querySelectorAll('.toolbar input.search').length
            });
          })()
        `);

        // Вкладка «ИИ-чат»: поле вопроса, кнопка настроек, подсказки.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('ИИ-чат') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 700));
        const ai = await win.webContents.executeJavaScript(`
          (function () {
            var panel = document.querySelector('.ai-tab');
            return JSON.stringify({
              hasPanel: !!panel,
              hasInput: document.querySelectorAll('.ai-input input').length,
              hasSettingsButton: Array.prototype.slice.call(document.querySelectorAll('.ai-tab button'))
                .some(function (b) { return b.textContent.indexOf('Настройки ИИ') >= 0; }),
              prompts: document.querySelectorAll('.ai-prompts button').length,
              log: document.querySelectorAll('.ai-log').length
            });
          })()
        `);

        const scriptParsed = JSON.parse(String(script)) as {
          lineIdOk?: boolean;
          lineInView?: boolean;
          overflowX?: number;
          overflowProbe?: number;
          codeWidth?: number;
          cardWidth?: number;
        };
        if ((scriptParsed.overflowX ?? 0) > 1) {
          throw new Error(`Горизонтальное переполнение окна: ${scriptParsed.overflowX}px`);
        }
        if ((scriptParsed.overflowProbe ?? 0) > 1) {
          throw new Error(`Длинная строка скрипта выходит за окно: ${scriptParsed.overflowProbe}px`);
        }
        if (!scriptParsed.lineIdOk || !scriptParsed.lineInView) {
          throw new Error('Строки скрипта без id «sl-N» — не работает переход к строке (поиск, находка, «перейти»)');
        }


        // ИИ-слой: обработчики IPC должны быть зарегистрированы при старте приложения.
        const aiStatus = await win.webContents.executeJavaScript(`
          (function () {
            return window.qa.aiStatus().then(function (s) {
              return JSON.stringify({
                ok: true,
                provider: s && s.provider,
                providers: (s && s.providers || []).length
              });
            }, function (e) {
              return JSON.stringify({ ok: false, error: String((e && e.message) || e) });
            });
          })()
        `);
        const aiStatusParsed = JSON.parse(String(aiStatus)) as { ok: boolean; error?: string };
        if (!aiStatusParsed.ok) throw new Error(`ИИ-статус недоступен: ${aiStatusParsed.error}`);

        // Режим конфиденциальности без локальной модели: шаг «Промпт ИИ» закономерно
        // недоступен (внешним провайдерам в этом режиме нельзя) — шаг помечается
        // пропуском вместо падения: настройки пользователя smoke не меняет.
        // (До const aiSettings ниже — иначе затенение имени.)
        // Настройки ИИ: файл + умолчания (как aiSettings() в main.ts).
        const aiFile = resolve(app.getPath('userData'), 'ai-config.json');
        const saved = existsSync(aiFile) ? JSON.parse(readFileSync(aiFile, 'utf8')) : {};
        const conf = resolveAi({}, { ai: saved });
        const promptChain = providerChain(conf.provider, conf.fallback);
        const promptSkipped = Boolean(conf.sensitive)
          && promptChain.every((id) => PROVIDERS[id]?.external !== false);

        // Блок «Настройки ИИ» должен открываться по кнопке.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.ai-tab button'))
              .filter(function (b) { return b.textContent.indexOf('Настройки ИИ') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 500));
        const aiSettingsDom = await win.webContents.executeJavaScript(`
          (function () {
            return JSON.stringify({
              block: document.querySelectorAll('.ai-settings').length,
              rows: document.querySelectorAll('.ai-settings .kv tr').length,
              keyInputs: document.querySelectorAll('.ai-keys input').length
            });
          })()
        `);
        // Блок «Промпт запроса» должен открываться и показывать текст промпта.
        const aiPrompt = promptSkipped
          ? ''
          : await win.webContents.executeJavaScript(`
          (function () {
            var d = document.querySelector('.ai-prompt');
            if (!d) return JSON.stringify({ ok: false, error: 'нет блока промпта' });
            d.open = true;
            d.dispatchEvent(new Event('toggle'));
            return window.qa.aiPrompt({
              question: 'что исправить в первую очередь?',
              app: { title: 'Продажи РФ', platform: 'qlik-sense' },
              summary: {
                summary: { findings: { total: 1, bySeverity: { error: 1 } }, score: 70 },
                findings: [{ ruleId: 'S001', severity: 'error', title: 'Без ключа', count: 1 }]
              }
            }).then(function (p) {
              return JSON.stringify({
                ok: Boolean(p && p.ok),
                provider: p && p.provider,
                hasSystem: Boolean(p && p.system),
                hasUser: Boolean(p && p.user),
                userLen: p && p.user ? p.user.length : 0
              });
            }, function (e) {
              return JSON.stringify({ ok: false, error: String((e && e.message) || e) });
            });
          })()
        `);
        const aiPromptParsed: {
          ok: boolean; error?: string; provider?: string; hasSystem?: boolean; hasUser?: boolean; userLen?: number; skipped?: boolean;
        } = promptSkipped
          ? { ok: true, hasSystem: true, hasUser: true, skipped: true }
          : JSON.parse(String(aiPrompt));
        if (!promptSkipped && !aiPromptParsed.ok) {
          throw new Error(`Промпт ИИ недоступен: ${aiPromptParsed.error}`);
        }
        if (!promptSkipped && (!aiPromptParsed.hasSystem || !aiPromptParsed.hasUser)) {
          throw new Error('Промпт ИИ собран без системной инструкции или без текста запроса');
        }

        // Переписка ИИ-чата должна переживать перезапуск: она лежит в
        // localStorage отдельно для каждого приложения.
        const aiChat = await win.webContents.executeJavaScript(`
          (function () {
            var key = 'qa.ai.chat.smoke-app';
            localStorage.setItem(key, JSON.stringify([{ role: 'user', text: 'проверка' }]));
            var raw = localStorage.getItem(key);
            var parsed = raw ? JSON.parse(raw) : [];
            var other = localStorage.getItem('qa.ai.chat.smoke-other');
            return JSON.stringify({
              saved: Array.isArray(parsed) && parsed.length === 1 && parsed[0].text === 'проверка',
              separate: other === null
            });
          })()
        `);
        const aiChatParsed = JSON.parse(String(aiChat)) as { saved?: boolean; separate?: boolean };
        if (!aiChatParsed.saved) throw new Error('Переписка ИИ-чата не сохраняется в localStorage');
        if (!aiChatParsed.separate) throw new Error('Переписка ИИ-чата смешивается между приложениями');

        // Переключатель шрифта должен менять размеры интерфейса: база задана
        // в rem, а масштаб — на html.
        const fontScale = await win.webContents.executeJavaScript(`
          (function () {
            var root = document.documentElement;
            var sizeAt = function (v) {
              root.style.setProperty('--ui-scale', String(v));
              return parseFloat(getComputedStyle(document.body).fontSize);
            };
            var small = sizeAt(1);
            var mid = sizeAt(1.15);
            var big = sizeAt(1.3);
            root.style.setProperty('--ui-scale', '1.15');
            return JSON.stringify({ small: small, mid: mid, big: big });
          })()
        `);
        const fontParsed = JSON.parse(String(fontScale)) as { small: number; mid: number; big: number };
        if (!(fontParsed.mid > fontParsed.small && fontParsed.big > fontParsed.mid)) {
          throw new Error('Переключатель размера шрифта не меняет размеры интерфейса');
        }

        // Вкладка «Формирование»: модель данных в трёх состояниях (аккордеоны)
        // с карточкой «Качество модели» наверху. Урок 0.25.2: вкладка без
        // данных не ловилась smoke'ом — проверяем отрисовку и схему.
        await win.webContents.executeJavaScript(`
          (function () {
            var btn = Array.prototype.slice.call(document.querySelectorAll('.menu .nav-item'))
              .filter(function (b) { return b.textContent.indexOf('Формирование') === 0; })[0];
            if (btn) btn.click();
            return true;
          })()
        `);
        await new Promise((r) => setTimeout(r, 600));
        const schemaState = await win.webContents.executeJavaScript(`
          (function () {
            return JSON.stringify({
              quality: document.querySelectorAll('.ms-quality').length,
              sections: document.querySelectorAll('.ms-sec').length,
              filters: document.querySelectorAll('.ms-filters button').length,
              tables: document.querySelectorAll('.ms-node').length,
              links: document.querySelectorAll('.ms-link').length,
              fields: document.querySelectorAll('.ms-field').length,
              // Один маркер на поле (0.29–0.37 рисовали две-три точки подряд).
              // Ключевые поля в анализе файла неизвестны — их проверяет
              // test/lineage-tab-render.test.js; здесь — любые поля вкладки.
              fieldsMultiMark: Array.prototype.filter.call(
                document.querySelectorAll('.ms-field'),
                function (el) { return (el.textContent.match(/●/g) || []).length > 1; }
              ).length,
              legendItems: document.querySelectorAll('.legend-item').length,
              // Предупреждение о нераскрытом включении: одна строка, без закомментированного.
              includeWarn: Array.prototype.filter.call(
                document.querySelectorAll('[role=alert]'),
                function (el) { return el.textContent.indexOf('включения не раскрыты') !== -1; }
              ).length,
              includeWarnLines: Array.prototype.filter.call(
                document.querySelectorAll('[role=alert] div'),
                function (el) { return el.textContent.indexOf('не раскрыто:') !== -1; }
              ).length,
              // Кольцо не зелёное при неполной оценке.
              greenRingWithPartial: !!document.querySelector('.ms-quality .ring.g')
                && document.querySelector('.ms-quality').textContent.indexOf('Оценка неполная') !== -1
            });
          })()
        `);
        const schemaParsed = JSON.parse(String(schemaState)) as {
          quality: number; sections: number; filters: number; tables: number; links: number; fields: number;
          fieldsMultiMark: number; legendItems: number; includeWarn: number; includeWarnLines: number;
          greenRingWithPartial: boolean;
        };
        // Скриншот пишем до проверок: пусть smoke падает, но снимок остаётся.
        const shotDir = app.isPackaged
          ? resolve(app.getPath('userData'), 'qa-smoke')
          : resolve(app.getAppPath(), 'out');
        if (!existsSync(shotDir)) mkdirSync(shotDir, { recursive: true });
        writeFileSync(resolve(shotDir, 'smoke-model.png'), (await win.webContents.capturePage()).toPNG());
        // Переключатель секций: клик сворачивает раскрытую секцию (aria-expanded).
        const secToggle = await win.webContents.executeJavaScript(`
          (function () {
            return new Promise(function (resolve) {
              var head = document.querySelector('.ms-sec button[aria-expanded]');
              if (!head) { resolve(JSON.stringify({ skipped: true })); return; }
              var was = head.getAttribute('aria-expanded');
              head.click();
              // React перерисовывает узел — читаем состояние после рендера.
              setTimeout(function () {
                var now = document.querySelector('.ms-sec button[aria-expanded]');
                resolve(JSON.stringify({ skipped: false, was: was, now: now ? now.getAttribute('aria-expanded') : '?' }));
              }, 400);
            });
          })()
        `);
        const secParsed = JSON.parse(String(secToggle)) as { skipped?: boolean; was?: string; now?: string };
        if (!secParsed.skipped && secParsed.was === secParsed.now) {
          throw new Error(`Секция «Формирования» не переключается: ${secParsed.was} → ${secParsed.now}`);
        }

        if (!schemaParsed.quality || schemaParsed.sections !== 3 || !schemaParsed.tables) {
          throw new Error(`Модель данных не отрисовалась: ${String(schemaState)}; ошибки консоли: ${consoleErrors.join(' | ').slice(0, 800)}`);
        }
        if (schemaParsed.fieldsMultiMark > 0) {
          throw new Error(`Полей больше чем с одной точкой-маркером: ${schemaParsed.fieldsMultiMark}`);
        }
        if (schemaParsed.legendItems < 8) {
          throw new Error(`Легенда схемы неполная: ${schemaParsed.legendItems} пунктов`);
        }
        if (schemaParsed.includeWarn !== 1 || schemaParsed.includeWarnLines !== 1) {
          throw new Error(`Предупреждение о включениях: блоков ${schemaParsed.includeWarn}, строк ${schemaParsed.includeWarnLines} (ожидалось 1 и 1)`);
        }
        if (schemaParsed.greenRingWithPartial) {
          throw new Error('Кольцо качества зелёное при неполной оценке');
        }

        const image = await win.webContents.capturePage();

        // В упакованном приложении app.asar доступен только для чтения —
        // скриншот пишем в каталог пользователя.
        const out = app.isPackaged
          ? resolve(app.getPath('userData'), 'qa-smoke')
          : resolve(app.getAppPath(), 'out');
        if (!existsSync(out)) mkdirSync(out, { recursive: true });
        writeFileSync(resolve(out, 'smoke.png'), image.toPNG());

        const fixture = resolve(app.getAppPath(), '../test/fixtures/app-graph.json');
        let findingsOnFixture = null;
        if (existsSync(fixture)) {
          const graph = JSON.parse(readFileSync(fixture, 'utf8'));
          findingsOnFixture = analyze(graph as never, {}).findings.length;
        }

        console.log('SMOKE OK', JSON.stringify({
          applyClicked: applyParsed.skipped ? false : true,
          electron: process.versions.electron,
          chrome: process.versions.chrome,
          node: process.versions.node,
          platform: process.platform,
          arch: process.arch,
          packaged: app.isPackaged,
          appPath: app.getAppPath(),
          rules: ALL_RULES.length,
          categories: CATEGORIES,
          findingsOnFixture,
          catalog: JSON.parse(String(catalog)),
          library: JSON.parse(String(library)),
          connect: JSON.parse(String(connect)),
          analysis: JSON.parse(String(analysis)),
          script: JSON.parse(String(script)),
          model: JSON.parse(String(model)),
          ai: JSON.parse(String(ai)),
          aiStatus: aiStatusParsed,
          aiSettings: JSON.parse(String(aiSettingsDom)),
          aiPrompt: aiPromptParsed,
          aiChat: aiChatParsed,
          scoreTab: scoreParsed,
          consoleErrors: consoleErrors.slice(0, 5),
          fontScale: fontParsed,
          screenshot: resolve(out, 'smoke.png'),
        }, null, 2));
      } catch (err) {
        console.error('SMOKE FAILED', err);
        smokeFailed = true;
      } finally {
        // app.quit() выходит с кодом 0 даже при process.exitCode = 1 — затвор
        // релиза не замечал провал. При провале выходим явно с кодом 1.
        if (smokeFailed) app.exit(1);
        else app.quit();
      }
    })();
  });
}
