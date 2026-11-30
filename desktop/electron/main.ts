/**
 * Main-процесс Electron.
 *
 * Здесь живёт ядро анализа (папка ../../src ядра проекта) — renderer получает
 * только данные через IPC и не имеет прямого доступа к файловой системе.
 */
import { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } from 'electron';
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, appendFileSync, renameSync, readdirSync, Dirent} from 'node:fs';
import { resolve as resolvePath, resolve } from 'node:path';
import enigma from 'enigma.js';
import NodeWebSocket from 'ws';
import { extractFromEngine, buildEngineUrl, ENIGMA_SCHEMA } from '../../src/extract/engine.js';
import { listApps } from '../../src/extract/session.js';
import { appUrl } from '../../src/extract/url.js';
import { analyze } from '../../src/analyzer.js';
import { ALL_RULES, CATEGORIES } from '../../src/rules/index.js';
import { DOMAIN_IDS, DOMAIN_LABELS, domainForRule } from '../../src/rules/domains.js';
import { extractFromFile } from '../../src/connectors/file.js';
import { renderHtml } from '../../src/report/html.js';
import { runDoctor } from '../../src/cli/doctor.js';
import { listLibrary, libraryAsQvs, librarySubs } from '../../src/script/library.js';
import { maskSecrets, maskUrl } from '../../src/logging/mask.js';
import { readRulesConfig, writeRulesConfig, sanitizeRulesConfig, RULES_CONFIG_FILE } from '../../src/rules/config.js';
import { applyPatchToScript } from '../../src/report/fixes.js';
import { openHistory, saveRun, listRuns, compareRuns, latestRunForApp, RULES_VERSION } from '../../src/history.js';
import { fetchQrsApps, fetchQrsVersion } from '../../src/extract/qrs.js';
import { renderCsv, FINDINGS_COLUMNS } from '../../src/report/csv.js';
import { buildXlsx } from '../../src/report/xlsx.js';
import { normalizeCredentials, isSessionUsable, parseCredentials } from '../../src/session/credentials.js';
import { analyze as aiAnalyze, buildPromptPreview, providerChain, PROVIDERS } from '../../src/ai/index.js';
import { refactorScript } from '../../src/ai/refactor.js';
import { AiError } from '../../src/ai/errors.js';
import { resolveAi, resolveQrs } from '../../src/config.js';
import * as httpntlm from 'httpntlm';

let mainWindow: BrowserWindow | null = null;

/**
 * Встроенная (Kerberos/NTLM) аутентификация доменных серверов Qlik.
 *
 * AccessPoint QlikView обычно настроен на Windows-аутентификацию: Safari
 * входит автоматически по системному билету macOS, а Chromium без явного
 * whitelist серверов negotiate не делает — AccessPoint отвечает «Login Failed».
 * Свитчи применяются только при старте приложения, поэтому список — константа;
 * дополнительные хосты можно передать через QLIK_AUTH_HOSTS (через запятую).
 */
const INTEGRATED_AUTH_HOSTS = [
  'dc3-qliks-ap-03.onyx.local',
  'onyx-qlick.onyx.local',
  ...(process.env.QLIK_AUTH_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean),
];
for (const h of INTEGRATED_AUTH_HOSTS) {
  app.commandLine.appendSwitch('auth-server-whitelist', `*${h}`);
  app.commandLine.appendSwitch('auth-negotiate-delegate-whitelist', `*${h}`);
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Qlik Analyzer',
    backgroundColor: '#f5f7fa',
    webPreferences: {
      preload: resolve(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const indexHtml = resolve(__dirname, '../renderer/index.html');
  if (existsSync(indexHtml)) {
    void mainWindow.loadFile(indexHtml);
  } else {
    mainWindow.loadURL('data:text/html;charset=utf-8,<h1>Сборка renderer не найдена</h1>');
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Открываем наружу только веб-ссылки (аудит D5: без проверки схемы
    // обработчик мог передать shell.openExternal любой протокол).
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Падение процесса рендера (в т.ч. из-за устаревшего Code Cache после
  // обновления) делало окно пустым — перезагружаем содержимое.
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    if (details.reason !== 'clean-exit') {
      mainWindow?.webContents.reload();
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  if (process.env.QA_SMOKE) void runSmokeCheck();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

/**
 * Автоматическая проверка приложения (этап 0): рендер, IPC, работа ядра.
 * Запуск: npm run smoke  ->  out/smoke.png + вывод в консоль.
 */
async function runSmokeCheck(): Promise<void> {
  const win = mainWindow;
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
        const conf = aiSettings();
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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ------------------------------ IPC ---------------------------------- */

ipcMain.handle('app:info', () => ({
  appVersion: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  v8: process.versions.v8,
  platform: process.platform,
  arch: process.arch,
  locale: app.getLocale(),
  cwd: process.cwd(),
}));

ipcMain.handle('core:rules', () => ({
  total: ALL_RULES.length,
  categories: CATEGORIES.map((c) => ({
    name: c,
    count: ALL_RULES.filter((r) => r.category === c).length,
  })),
  // Домены — «какая забота», а не «в каком файле лежит правило».
  domains: (DOMAIN_IDS as string[]).map((id) => ({
    id,
    label: (DOMAIN_LABELS as Record<string, string>)[id] ?? id,
    count: ALL_RULES.filter((r) => domainForRule(r.id, r.category) === id).length,
  })),
  rules: ALL_RULES.map((r) => ({
    id: r.id,
    category: r.category,
    severity: r.severity,
    title: r.title,
    description: r.description,
    recommendation: r.recommendation,
    platforms: r.platforms,
    domain: domainForRule(r.id, r.category),
  })),
}));

/** Путь к файлу конфигурации правил в каталоге данных приложения. */
function rulesConfigPath(): string {
  return resolve(app.getPath('userData'), RULES_CONFIG_FILE);
}

// Каталог готовых функций скрипта: список, код выбранных подпрограмм
// и разбор собственной библиотеки .qvs.
ipcMain.handle('core:library', () => ({ functions: listLibrary() }));

ipcMain.handle('core:library-qvs', async (_e, ids: string[]) => {
  const { fileName, content } = libraryAsQvs(ids);
  const result = await dialog.showSaveDialog({
    title: 'Сохранить библиотеку скрипта',
    defaultPath: fileName,
    filters: [{ name: 'Qlik Script', extensions: ['qvs'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  writeFileSync(result.filePath, content, 'utf8');
  return { canceled: false, path: result.filePath };
});

ipcMain.handle('core:library-subs', (_e, script: string) => ({ subs: librarySubs(script ?? '') }));
/** Настройки правил из файла (влияют на каждый анализ). */
function currentRules(): object {
  return readRulesConfig(rulesConfigPath()).rules ?? {};
}

ipcMain.handle('core:analyze-file', async (_e, filePath: string) => {
  const full = resolve(filePath);
  const isQvw = full.toLowerCase().endsWith('.qvw');
  const isQvsApp = full.toLowerCase().endsWith('.qvs');
  const graph = await extractFromFile({
    file: full,
    fileType: isQvw ? 'qvw' : (isQvsApp && !looksLikeText(full) ? 'qvs' : 'script'),
  });
  const result = analyze(graph as never, { rules: currentRules() });
  return {
    file: full,
    summary: result.summary,
    findings: result.findings,
    suppressed: result.suppressed,
    patch: result.patch,
    // Статистика правил — по ней строится чек-лист проверок по доменам.
    ruleStats: result.ruleStats,
    // Паттерны: корень проблемы — одна строка, места внутри.
    patterns: result.patterns,
    patternRules: result.patternRules,
    patternPlaces: result.patternPlaces,
    script: (graph as { script?: string }).script ?? '',
    // Ошибки скрипта по данным сервера — с номером строки.
    scriptErrors: (graph as { meta?: { scriptErrors?: unknown } })?.meta?.scriptErrors ?? [],
    // Модель данных и перечень выражений — для выгрузки в Excel и поиска.
    dataModel: result.dataModel,
    expressionIndex: result.expressionIndex,
    outline: result.outline,
    lineage: result.lineage,
    // Схема модели данных («снежинка») с пометками проблем.
    schema: result.schema,
    skipped: result.summary.skipped,
  };
});

ipcMain.handle('core:doctor', async (_e, opts: {
  url: string; user?: string; password?: string; qlikUser?: string; insecure?: boolean;
  appId?: string; cookie?: string; xrfKey?: string; csrfToken?: string;
}) => {
  // Шаги отправляем в renderer по мере появления — иначе при «молчащем» сервере
  // пользователь не видит ничего и не понимает, что происходит.
  const { steps, failed } = await runDoctor(
    {
      url: opts.url,
      user: opts.user,
      password: opts.password,
      qlikUser: opts.qlikUser,
      insecure: opts.insecure,
      cookie: opts.cookie,
      xrfKey: opts.xrfKey,
      csrfToken: opts.csrfToken,
    },
    (step) => {
      mainWindow?.webContents.send('doctor:step', step);
    },
  );
  return { steps, failed };
});

ipcMain.handle('core:open-dialog', async () => {
  const res = await dialog.showOpenDialog({
    title: 'Выберите файл для анализа',
    properties: ['openFile'],
    filters: [
      { name: 'Qlik-файлы', extensions: ['qvs', 'qvw', 'txt'] },
      { name: 'Все файлы', extensions: ['*'] },
    ],
  });
  return res.canceled ? null : res.filePaths[0];
});

// Мёртвые каналы core:preview-script и core:read-file удалены (аудит 0.30.0):
// renderer их не вызывает, а чтение произвольного файла по пути из renderer —
// лишняя опасная поверхность.

/**
 * Открывает сессию к движку Qlik и отдаёт глобальный объект.
 * Один и тот же путь используется для списка приложений и анализа.
 */
async function openQix(opts: {
  url: string; cookie?: string; xrfKey?: string; csrfToken?: string; user?: string;
  password?: string; insecure?: boolean; appId?: string;
}) {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.xrfKey) headers['X-Qlik-XrfKey'] = opts.xrfKey;
  if (opts.user && opts.password) {
    headers.Authorization = `Basic ${Buffer.from(`${opts.user}:${opts.password}`).toString('base64')}`;
  }
  const url = buildEngineUrl(opts.url, { csrfToken: opts.csrfToken, appId: opts.appId });
  const session = enigma.create({
    schema: ENIGMA_SCHEMA,
    url,
    createSocket: (u: string) => new NodeWebSocket(u, {
      headers,
      ...(opts.insecure ? { rejectUnauthorized: false } : {}),
    }) as unknown as WebSocket,
  });
  const qix = await session.open();
  return { qix, session, url };
}

/** Пакетный анализ всех приложений сервера с прогрессом и возможностью отмены. */
let batchCancelRequested = false;

ipcMain.handle('core:analyze-all', async (_e, opts: {
  url: string; cookie?: string; xrfKey?: string; csrfToken?: string;
  user?: string; password?: string; insecure?: boolean; platform?: string;
  pauseMs?: number; useCache?: boolean; appIds?: string[];
}) => {
  const { analyzeAll } = await import('../../src/batch.js');
  batchCancelRequested = false;
  const { results, totals } = await analyzeAll({
    url: opts.url,
    cookie: opts.cookie,
    xrfKey: opts.xrfKey,
    csrfToken: opts.csrfToken,
    user: opts.user,
    password: opts.password,
    insecure: opts.insecure,
    // undefined = платформа определяется автоматически по типу API экстрактора.
    platform: opts.platform,
    // Вложенно, как при одиночном анализе: иначе подавления (rules.suppress)
    // и остальные настройки при пакетном прогоне не работают.
    rules: currentRules(),
    pauseMs: opts.pauseMs ?? 1000,
    // Пустой список — анализируем все приложения сервера.
    appIds: opts.appIds?.length ? opts.appIds : undefined,
    cacheDir: resolve(app.getPath('userData'), 'cache'),
    useCache: opts.useCache !== false,
    shouldStop: () => batchCancelRequested,
    onProgress: (p) => mainWindow?.webContents.send('batch:progress', p),
  });
  return { results, totals };
});

ipcMain.handle('core:cancel-batch', () => {
  batchCancelRequested = true;
  return true;
});

/** Экспорт отчёта в HTML (и JSON) и открытие его в браузере. */
ipcMain.handle('core:export-report', async (_e, payload: {
  appName: string; summary: unknown; findings: unknown; patch: unknown; ruleStats: unknown;
}) => {
  const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const safeName = String(payload.appName || 'app').replace(/[^\wа-яА-Я ._-]/g, '_').slice(0, 60);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const htmlPath = resolve(dir, `${safeName} ${stamp}.html`);
  const jsonPath = resolve(dir, `${safeName} ${stamp}.json`);

  const result = {
    summary: payload.summary,
    findings: payload.findings,
    patch: payload.patch,
    ruleStats: payload.ruleStats,
  };
  writeFileSync(htmlPath, renderHtml(result), 'utf8');
  writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  await shell.openPath(htmlPath);
  return { htmlPath, jsonPath };
});

/** Экспорт сводного отчёта по пакетному прогону (HTML + JSON). */
// Мёртвый канал core:export-summary удалён (аудит 0.30.0): сводный экспорт
// идёт через export-csv/export-xlsx/PDF на вкладке «Сводный отчёт».
ipcMain.handle('core:rules-config', () => readRulesConfig(rulesConfigPath()));

/** Путь к локальной базе истории анализов. */
function historyPath(): string {
  return resolve(app.getPath('userData'), 'history.sqlite');
}

/** Сохранение прогона в историю. */
ipcMain.handle('core:history-save', async (_e, payload: {
  appId: string; appName?: string; at?: string; score?: number;
  summary?: unknown; findings?: unknown[];
}) => {
  const db = await openHistory(historyPath());
  try {
    const summary = (payload.summary ?? {}) as { scoreVersion?: number };
    const runId = saveRun(db, {
      appId: payload.appId,
      appName: payload.appName ?? '',
      at: payload.at,
      score: payload.score ?? 0,
      summary: summary as never,
      findings: (payload.findings ?? []) as never[],
      rulesVersion: RULES_VERSION,
      // Версия формулы берётся из сводки анализа: по ней тренд сравнивает
      // только сопоставимые прогоны.
      scoreVersion: summary.scoreVersion ?? 1,
    });
    return { runId };
  } finally {
    db.close();
  }
});

/** Список прогонов из истории. */
ipcMain.handle('core:history-list', async (_e, opts: { appId?: string; limit?: number }) => {
  const db = await openHistory(historyPath());
  try {
    return listRuns(db, opts ?? {});
  } finally {
    db.close();
  }
});

/** Последний прогон по приложению. */
ipcMain.handle('core:history-latest', async (_e, opts: { appId: string }) => {
  const db = await openHistory(historyPath());
  try {
    return latestRunForApp(db, opts.appId);
  } finally {
    db.close();
  }
});

/** Сравнение прогона с базовой линией. */
ipcMain.handle('core:history-compare', async (_e, opts: { baselineId: number; currentId: number }) => {
  const db = await openHistory(historyPath());
  try {
    return compareRuns(db, opts.baselineId, opts.currentId);
  } finally {
    db.close();
  }
});

/** Выгрузка плоской таблицы находок в CSV. */
ipcMain.handle('core:export-findings-csv', async (_e, payload: { rows: Record<string, string | number>[]; fileName?: string }) => {
  const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const file = resolve(dir, `${payload.fileName ?? 'Находки'} ${stamp}.csv`);
  writeFileSync(file, renderCsv(payload.rows ?? []), 'utf8');
  return { path: file };
});

/** Выгрузка плоской таблицы находок в Excel. */
ipcMain.handle('core:export-findings-xlsx', async (_e, payload: { rows: Record<string, string | number>[]; fileName?: string }) => {
  const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const file = resolve(dir, `${payload.fileName ?? 'Находки'} ${stamp}.xlsx`);
  const rows = (payload.rows ?? []).map((r) => FINDINGS_COLUMNS.map((c) => r[c.key] ?? ''));
  writeFileSync(file, buildXlsx(FINDINGS_COLUMNS.map((c) => c.title), rows), 'utf8');
  return { path: file };
});

/** Выгрузка модели данных приложения в Excel (листы на таблицы, поля, объекты). */
ipcMain.handle('core:export-data-model', async (_e, payload: {
  sheets: { name: string; headers: string[]; rows: (string | number)[][] }[];
  fileName?: string;
}) => {
  const { buildXlsxBook } = await import('../../src/report/xlsx.js');
  const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const file = resolve(dir, `${payload.fileName ?? 'Модель данных'} ${stamp}.xlsx`);
  writeFileSync(file, buildXlsxBook(payload.sheets ?? []), 'utf8');
  return { path: file };
});

/** Каталог правил в Excel: все правила с кодами, важностью и описаниями. */
ipcMain.handle('core:export-rules-catalog', async () => {
  const { buildXlsx } = await import('../../src/report/xlsx.js');
  const { DOMAIN_LABELS, domainForRule } = await import('../../src/rules/domains.js');
  const { platformLabel, isRuleApplicable, PLATFORM_SENSE, PLATFORM_VIEW } = await import('../../src/rules/platforms.js');
  const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const file = resolve(dir, `Каталог правил ${stamp}.xlsx`);
  const SEVERITY_LABELS: Record<string, string> = { error: 'Ошибка', warning: 'Предупреждение', info: 'Замечание' };
  const CATEGORY_LABELS: Record<string, string> = {
    Quality: 'Качество выражений', Resources: 'Ресурсы и данные',
    Practices: 'Практики разработки', Script: 'Скрипт загрузки',
  };
  const rows = ALL_RULES
    .map((r) => ({
      code: r.id,
      human: r.humanTitle ?? r.title,
      category: CATEGORY_LABELS[r.category] ?? r.category,
      severity: SEVERITY_LABELS[r.severity] ?? r.severity,
      domain: (DOMAIN_LABELS as Record<string, string>)[domainForRule(r.id, r.category)] ?? '',
      platforms: [platformLabel(PLATFORM_SENSE), platformLabel(PLATFORM_VIEW)]
        .filter((_, i) => isRuleApplicable(r, i === 0 ? PLATFORM_SENSE : PLATFORM_VIEW))
        .join(', '),
      what: r.whatHappened ?? '',
      description: r.description ?? '',
      recommendation: r.recommendation ?? '',
    }))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((r) => [r.code, r.human, r.category, r.severity, r.domain, r.platforms, r.what, r.description, r.recommendation]);
  writeFileSync(file, buildXlsx(
    ['Код', 'Правило', 'Категория', 'Важность', 'Домен', 'Платформы', 'Что случилось', 'Описание', 'Рекомендация'],
    rows, 'Правила',
  ), 'utf8');
  return { path: file };
});

ipcMain.handle('core:rules-config-save', (_e, config: object) => {
  const clean = sanitizeRulesConfig(config, ALL_RULES.map((r) => r.id));
  const path = writeRulesConfig(rulesConfigPath(), clean);
  return { path, config: clean };
});

/** Экспорт настроек правил в выбранный файл. */
ipcMain.handle('core:rules-config-export', async () => {
  const res = await dialog.showSaveDialog({
    title: 'Сохранить настройки правил',
    defaultPath: 'rules.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  const config = readRulesConfig(rulesConfigPath());
  writeFileSync(res.filePath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  return { canceled: false, path: res.filePath };
});

/** Импорт настроек правил из выбранного файла. */
ipcMain.handle('core:rules-config-import', async () => {
  const res = await dialog.showOpenDialog({
    title: 'Загрузить настройки правил',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePaths[0]) return { canceled: true };
  const raw = JSON.parse(readFileSync(res.filePaths[0], 'utf8'));
  const clean = sanitizeRulesConfig(raw, ALL_RULES.map((r) => r.id));
  const path = writeRulesConfig(rulesConfigPath(), clean);
  return { canceled: false, path, config: clean };
});

/**
 * «Отчёт для руководителя»: готовый HTML печатается в PDF скрытым окном
 * и сохраняется в «Документы/QlikAnalyzer». Новых зависимостей нет —
 * printToPDF встроен в Electron.
 */
ipcMain.handle('core:print-report', async (_e, payload: { html: string; appName?: string }) => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(payload?.html ?? ''))}`);
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
    });
    const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const safeName = String(payload?.appName || 'app').replace(/[^\wа-яА-Я ._-]/g, '_').slice(0, 60);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const file = resolve(dir, `${safeName} ${stamp}-отчёт.pdf`);
    writeFileSync(file, pdf);
    return { path: file };
  } finally {
    win.destroy();
  }
});

/**
 * Экспорт изменённого скрипта в файл .qvs (обычный текстовый скрипт —
 * именно так его выгружает сам Qlik Sense Desktop).
 */
ipcMain.handle('core:export-script', async (_e, payload: {
  appName?: string; script: string; patch?: { script?: string };
  /** Готовый предложенный скрипт — выгружается как есть (вкладка «Улучшенный скрипт»). */
  finalScript?: string;
}) => {
  const dir = resolve(app.getPath('documents'), 'QlikAnalyzer');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const safeName = String(payload.appName || 'app').replace(/[^\wа-яА-Я ._-]/g, '_').slice(0, 60);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const file = resolve(dir, `${safeName} ${stamp}-скрипт.qvs`);
  const text = typeof payload.finalScript === 'string' && payload.finalScript.trim()
    ? `${payload.finalScript.replace(/\s+$/, '')}\n`
    : applyPatchToScript(payload.script ?? '', payload.patch ?? {});
  writeFileSync(file, text, 'utf8');
  return { path: file };
});

/** Сессионная cookie хаба и ключи хранятся в зашифрованном виде (safeStorage). */
const CREDS_FILE = 'hub-credentials.bin';

/**
 * Файл сессии — на каждый сервер свой: Sense и QlikView хранят разные
 * cookie, и переключение между ними не требует повторного входа.
 * Файл без суффикса — прежнее единственное хранилище (совместимость).
 */
function credsFileFor(host?: string): string {
  const h = String(host ?? '').trim().toLowerCase().replace(/[^\w.-]/g, '_');
  return h ? `hub-credentials-${h}.bin` : CREDS_FILE;
}

ipcMain.handle('core:save-credentials', (_e, creds: {
  hubUrl: string; cookie: string; xrfKey?: string; csrfToken?: string; at?: string;
}) => {
  // Время получения сессии: по нему видно, что сессия истекла и пора войти заново.
  // Значения приводим к строкам в ядре: если сюда попадёт объект, в файл ляжет
  // «[object Object]» — такой файл потом не читается и сессия не восстанавливается.
  const payload = normalizeCredentials(creds);
  if (!isSessionUsable(payload)) throw new Error('Сессия хаба пуста — сохранять нечего.');
  const blob = safeStorage.encryptString(JSON.stringify(payload));
  // Сессия привязана к серверу: у Sense и QlikView — свои файлы.
  let host = '';
  try { host = new URL((payload as { hubUrl?: string }).hubUrl ?? '').hostname; } catch { host = ''; }
  const file = resolve(app.getPath('userData'), credsFileFor(host));
  // Пишем через временный файл: оборванная запись не должна оставлять мусор.
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, blob);
  renameSync(tmp, file);
  return true;
});

/**
 * NTLM-вход в QlikView AccessPoint: программное NTLMv2-рукопожатие
 * (Chromium на macOS NTLM не делает). Cookie сессии сохраняется
 * в per-host хранилище профиля QlikView; пароль не сохраняется.
 */
ipcMain.handle('core:ntlm-login', async (_e, payload: {
  loginUrl: string; username: string; domain?: string; password: string; insecure?: boolean;
}) => {
  // httpntlm — проверенная библиотека NTLM (Type1/2/3 с Version-полем,
  // корректные буферы): против IIS/QVS работает там, где ручная эмуляция
  // давала 400 malformed. Cookie сессии сохраняются в per-host хранилище;
  // пароль не сохраняется.
  const loginUrl = String(payload?.loginUrl ?? '');
  return await new Promise((resolve) => {
    httpntlm.get({
      url: loginUrl,
      username: String(payload?.username ?? ''),
      password: String(payload?.password ?? ''),
      domain: payload?.domain ? String(payload.domain) : '',
      workstation: 'QLIK-ANALYZER',
      rejectUnauthorized: Boolean(payload?.insecure),
    }, (err: Error | null, res: { statusCode?: number; headers?: Record<string, string | string[] | undefined>; body?: Buffer }) => {
      if (err) {
        resolve({ ok: false, error: maskSecrets(err.message ?? String(err)) });
        return;
      }
      const status = res.statusCode ?? 0;
      const rawCookies = res.headers?.['set-cookie'];
      const list = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      const pairs = list.map((l: string) => l.split(';')[0]).filter(Boolean);
      const cookieHeader = pairs.join('; ');
      if (status === 401 || status === 403) {
        resolve({ ok: false, error: 'Учётные данные отклонены сервером (HTTP 401). Проверьте логин, пароль и домен.' });
        return;
      }
      if (status >= 400) {
        resolve({ ok: false, error: `Сервер ответил HTTP ${status} после NTLM-рукопожатия.` });
        return;
      }
      let host = '';
      try { host = new URL(loginUrl).hostname; } catch { host = ''; }
      // Cookie сессии (если выдаются) сохраняем per-host для Doc API-коннектора.
      if (cookieHeader) {
        try {
          const creds = normalizeCredentials({
            hubUrl: loginUrl,
            cookie: cookieHeader,
            at: new Date().toISOString(),
          });
          if (isSessionUsable(creds)) {
            const blob = safeStorage.encryptString(JSON.stringify(creds));
            const file = resolvePath(app.getPath('userData'), credsFileFor(host));
            const tmp = `${file}.tmp`;
            writeFileSync(tmp, blob);
            renameSync(tmp, file);
          }
        } catch { /* cookie сохранить не удалось — не блокируем успех */ }
      }
      resolve({ ok: true, host, note: pairs.length
        ? `NTLM-аутентификация прошла; cookie сессии: ${pairs.map((p) => p.split('=')[0]).join(', ')}`
        : 'NTLM-аутентификация прошла (сессия привязана к соединению).' });
    });
  });
});

ipcMain.handle('core:load-credentials', async (_e, opts?: { host?: string }) => {
  // Сессия ищется по хосту текущего профиля; если файла для него ещё нет —
  // пробуем прежнее единственное хранилище (миграция со старых сборок),
  // но только если там лежит сессия именно этого сервера.
  const candidates: string[] = [credsFileFor(opts?.host), CREDS_FILE];
  for (const name of candidates) {
    const file = resolve(app.getPath('userData'), name);
    if (!existsSync(file)) continue;
    try {
      // Файл мог быть записан старой сборкой или прерванной записью — тогда в нём
      // не JSON, а мусор. Такой файл молча ломал бы восстановление сессии.
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(readFileSync(file));
      const creds = parseCredentials(result);
      if (!creds) continue;
      if (name === CREDS_FILE && opts?.host) {
        let legacyHost = '';
        try { legacyHost = new URL((creds as { hubUrl?: string }).hubUrl ?? '').hostname; } catch { legacyHost = ''; }
        if (legacyHost && legacyHost !== opts.host) continue; // сессия другого сервера
      }
      // Ключ хранения мог быть ротирован: перешифровываем файл новым ключом,
      // иначе следующая запись не расшифруется.
      if (shouldReEncrypt) {
        writeFileSync(file, await safeStorage.encryptStringAsync(result));
      }
      return creds;
    } catch {
      // битый файл — пробуем следующий кандидат
    }
  }
  return null;
});

ipcMain.handle('core:clear-credentials', (_e, opts?: { host?: string }) => {
  const file = resolve(app.getPath('userData'), credsFileFor(opts?.host));
  if (existsSync(file)) rmSync(file);
  return true;
});

/** Хосты, для которых разрешен самоподписанный сертификат (только по явному флагу).
 *  Отражает ТЕКУЩУЮ настройку соединения: снял галочку — хост выбывает из
 *  whitelist (аудит D5: раньше накапливался навсегда и на все окна). */
const allowedInsecureHosts = new Set<string>();

/** Хост из URL или пустая строка. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/** Синхронизировать whitelist с флагом «самоподписанный сертификат» прогона. */
function syncInsecureHost(url: string, insecure?: boolean): void {
  const host = hostOf(url);
  if (!host) return;
  if (insecure) allowedInsecureHosts.add(host);
  else allowedInsecureHosts.delete(host);
}

app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
  try {
    const host = new URL(url).hostname;
    if (allowedInsecureHosts.has(host)) {
      event.preventDefault();
      callback(true);
      return;
    }
  } catch { /* некорректный URL — обрабатываем как обычно */ }
  callback(false);
});

/**
 * Лог входа в хаб — пишем и в консоль, и в файл, чтобы разобраться без переустановки.
 * Все строки маскируются: cookie, CSRF-токен и XSRF-ключ в журнал попадать не должны.
 */
function hubLog(...args: unknown[]): void {
  const raw = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  const line = maskSecrets(`[${new Date().toISOString()}] ${raw}`);
  console.log(line);
  try {
    const file = resolve(app.getPath('userData'), 'hub-login.log');
    if (!existsSync(file)) writeFileSync(file, '', 'utf8');
    appendFileSync(file, `${line}\n`, 'utf8');
  } catch { /* лог не критичен */ }
}

/**
 * Вход в хаб: открываем окно браузера, пользователь вводит доменный пароль,
 * приложение само перехватывает cookie сессии и ключи рукопожатия.
 */
ipcMain.handle('core:open-hub', async (_e, opts: {
  hubUrl: string; appId?: string; insecure?: boolean;
  /** Страница входа: для QlikView — AccessPoint, для Sense — хаб (по умолчанию из hubUrl). */
  loginUrl?: string;
  /** Платформа: qv — не требует CSRF и не строит путь /sense/app. */
  platform?: 'sense' | 'qv';
}) => {
  const partition = 'persist:qlik-hub';
  const captured: { csrfToken?: string; xrfKey?: string; wsUrl?: string } = {};
  let host = '';
  try {
    host = new URL(opts.hubUrl).hostname;
  } catch { /* оставим пустым */ }
  if (opts.insecure && host) allowedInsecureHosts.add(host);
  else if (host) allowedInsecureHosts.delete(host);

  const win = new BrowserWindow({
    width: 1180,
    height: 860,
    title: 'Вход в Qlik — авторизуйтесь в браузере',
    // Окно показываем после загрузки страницы: иначе пользователь видит
    // чёрный прямоугольник и думает, что ничего не произошло.
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false },
  });

  /** Показать окно входа и вывести его на передний план. */
  const showLoginWindow = (): void => {
    if (win.isDestroyed()) return;
    if (!win.isVisible()) win.show();
    win.focus();
    win.moveTop();
    // На macOS окно может остаться за основным окном приложения.
    app.focus({ steal: true });
    hubLog('окно входа показано — авторизуйтесь в нём');
  };
  win.once('ready-to-show', showLoginWindow);

  // --- Перехват рукопожатия движка ---
  // CSRF-токен и XSRF-ключ ходят и в WS-рукопожатии, и в HTTP-запросах к движку.
  // Ловим оба источника: если соединение с движком переиспользуется и нового
  // WS не создаётся, токен всё равно виден в query-параметрах запросов.
  const grabTokenFromUrl = (raw: string): void => {
    try {
      const token = new URL(raw).searchParams.get('qlik-csrf-token');
      if (token) captured.csrfToken = token;
    } catch { /* некорректный URL — пропускаем */ }
  };
  const grabXrfFromHeaders = (headers: Record<string, string> | undefined): void => {
    for (const [k, v] of Object.entries(headers ?? {})) {
      if (k.toLowerCase() === 'x-qlik-xrfkey' && v) captured.xrfKey = v;
    }
  };
  const onDebuggerMessage = (
    _evt: unknown,
    method: string,
    params: Record<string, unknown>,
  ): void => {
    if (method === 'Network.webSocketCreated') {
      const url = String((params as { url?: string })?.url ?? '');
      captured.wsUrl = url;
      grabTokenFromUrl(url);
      // В журнал — только адрес без CSRF-токена.
      hubLog('WS создан:', maskUrl(url));
    }
    if (method === 'Network.webSocketWillSendHandshakeRequest') {
      grabXrfFromHeaders((params as { request?: { headers?: Record<string, string> } })?.request?.headers);
    }
    if (method === 'Network.requestWillBeSent') {
      const req = (params as { request?: { url?: string; headers?: Record<string, string> } })?.request;
      grabTokenFromUrl(String(req?.url ?? ''));
      grabXrfFromHeaders(req?.headers);
    }
  };

  // 1) Сначала грузим страницу: до первой навигации у Electron нет цели для
  //    CDP («target closed while handling command») — окно остаётся белым.
  const isQv = opts.platform === 'qv';
  const loginPage = opts.loginUrl || opts.hubUrl;
  const target = !isQv
    ? (opts.appId ? `${opts.hubUrl}/sense/app/${opts.appId}/overview` : `${opts.hubUrl}/sense/app`)
    : loginPage;
  hubLog('открываем:', target);
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    hubLog('did-fail-load:', code, desc, maskUrl(String(url ?? '')));
    // Окно молча не показывалось при ошибке загрузки (показ — по
    // ready-to-show) — пользователь думал, что «браузер не запустился».
    if (!win.isDestroyed() && !win.isVisible()) {
      win.show();
      win.focus();
      hubLog('окно показано с ошибкой загрузки — адрес страницы входа недоступен');
    }
  });
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) hubLog('консоль страницы:', message);
  });
  win.webContents.on('did-finish-load', () => {
    hubLog('страница загружена:', maskUrl(win.webContents.getURL()), '|', win.webContents.getTitle());
  });
  await win.loadURL(target);
  showLoginWindow();

  // 2) Подключаем отладчик и перезагружаем страницу: рукопожатие движка
  //    гарантированно попадёт в перехват.
  let hooked = false;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      if (!win.webContents.debugger.isAttached()) win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Network.enable');
      if (!hooked) {
        win.webContents.debugger.on('message', onDebuggerMessage);
        hooked = true;
      }
      hubLog('отладчик подключён, попытка', attempt, '— перезагружаем страницу');
      await win.reload();
      break;
    } catch (err) {
      hubLog('отладчик: попытка', attempt, 'не удалась:', (err as Error)?.message ?? err);
      try { win.webContents.debugger.detach(); } catch { /* уже отключён */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  // 3) Ждём cookie сессии: она появляется после успешного входа в хаб.
  const sessionCookie = await new Promise<{ name: string; value: string } | null>((resolvePromise) => {
    const started = Date.now();
    let settled = false;
    const finish = (value: { name: string; value: string } | null): void => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      resolvePromise(value);
    };
    const timer = setInterval(async () => {
      try {
        const cookies = await win.webContents.session.cookies.get({});
        // QlikView AccessPoint ставит cookie на путь /qlikview — фильтр по url
        // с голым доменом её терял; фильтруем по имени и домену хоста.
        const session = cookies.find((c) => c.name.toLowerCase() === 'x-qlik-session'
          && (host === '' || (c.domain ?? '').replace(/^\./, '') === host || (c.domain ?? '').endsWith(`.${host}`)));
        hubLog('ожидание cookie: найдено [', cookies.map((c) => c.name).join(', ') || '—',
          '] | CSRF-токен:', captured.csrfToken ? '✓' : '✗');
        if (session) { finish(session); return; }
      } catch (err) {
        hubLog('не удалось прочитать cookie:', (err as Error)?.message ?? err);
      }
      if (Date.now() - started > 300000) finish(null);
    }, 2000);
    win.on('closed', () => finish(null));
  });

  // 4) Cookie есть, а CSRF-токена нет: движок не открыл новое WS (соединение
  //    переиспользовано). Перезагружаем страницу — рукопожатие повторится.
  if (sessionCookie && !captured.csrfToken && opts.platform !== 'qv') {
    hubLog('cookie получена, но CSRF-токен не перехвачен — перезагружаем страницу');
    try {
      await win.reload();
    } catch (err) {
      hubLog('перезагрузка не удалась:', (err as Error)?.message ?? err);
    }
    const until = Date.now() + 20000;
    while (!captured.csrfToken && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  const result = sessionCookie
    ? {
      cookie: `${sessionCookie.name}=${sessionCookie.value}`,
      xrfKey: captured.xrfKey,
      csrfToken: captured.csrfToken,
      wsUrl: captured.wsUrl,
    }
    : null;

  hubLog('итог входа: cookie =', result?.cookie ? '✓' : '✗',
    '| CSRF =', result?.csrfToken ? '✓' : '✗',
    '| XSRF =', result?.xrfKey ? '✓' : '✗');

  try { win.webContents.debugger.detach(); } catch { /* уже отключён */ }
  if (!win.isDestroyed()) win.close();
  return result;
});

/** Список приложений, доступных на сервере. */
ipcMain.handle('core:list-apps', async (_e, opts: {
  url: string; cookie?: string; xrfKey?: string; csrfToken?: string; user?: string;
  password?: string; insecure?: boolean;
}) => {
  try {
    // Общий код ядра: сам выбирает метод — GetAppList для Qlik Sense,
    // GetDocList для QlikView (на «чужой» метод сервер отвечает «Method not found»).
    // Сессию открывает сам listApps: лишняя сессия здесь только мешала бы
    // (движок не отдаёт два открытых документа подряд).
    // notes — диагностика источников метаданных: какие адреса отвечали и
    // с каким покрытием (поток/владелец/тэги). Без неё пустой фильтр
    // выглядит как «сервер не отдал», хотя причина может быть в другом.
    const notes: string[] = [];
    const apps = await listApps({ ...opts, notes, qrs: qrsSettings() });
    return { apps, notes };
  } catch (err) {
    return { error: maskSecrets(String((err as Error)?.message ?? err)) };
  }
});

/**
 * Настройки репозитория QRS и проверка связи с ним.
 *
 * Без клиентского сертификата сервис отвечает 403 — поэтому в ответе
 * говорится прямо, чего не хватает.
 */
ipcMain.handle('core:qrs-status', async () => {
  const settings = qrsSettings();
  const base = {
    host: settings.host,
    port: settings.port,
    certPath: settings.certPath,
    keyPath: settings.keyPath,
    enabled: settings.enabled,
  };
  if (!settings.host) return { ...base, ok: false, note: 'хост репозитория не задан' };
  if (!settings.certPath) {
    return { ...base, ok: false, note: 'не задан путь к клиентскому сертификату' };
  }
  const version = await fetchQrsVersion({
    host: settings.host,
    port: settings.port,
    certPath: settings.certPath,
    keyPath: settings.keyPath,
    certPassword: settings.certPassword,
    insecure: settings.insecure,
  });
  if (!version.ok) return { ...base, ok: false, note: version.note };
  const apps = await fetchQrsApps({
    host: settings.host,
    port: settings.port,
    certPath: settings.certPath,
    keyPath: settings.keyPath,
    certPassword: settings.certPassword,
    insecure: settings.insecure,
  });
  return {
    ...base,
    ok: apps.ok,
    note: apps.ok ? `приложений ${apps.apps?.length ?? 0}` : apps.note,
    version: version.version ?? null,
  };
});

/** Сохраняет настройки репозитория QRS. */
ipcMain.handle('core:qrs-settings-save', (_e, settings: {
  host?: string; port?: number; certPath?: string; keyPath?: string; enabled?: boolean;
}) => {
  const current = readQrsConfig();
  writeQrsConfig({
    ...current,
    host: String(settings?.host ?? '').trim(),
    port: Number(settings?.port) || 4242,
    certPath: String(settings?.certPath ?? '').trim(),
    keyPath: String(settings?.keyPath ?? '').trim(),
    enabled: Boolean(settings?.enabled),
  });
  return true;
});

/** Полный анализ приложения на сервере. */
ipcMain.handle('core:analyze-app', async (_e, opts: {
  url: string; appId: string; cookie?: string; xrfKey?: string; csrfToken?: string;
  user?: string; password?: string; insecure?: boolean; platform?: string;
}) => {
  // Whitelist самоподписанных сертификатов отражает текущую настройку прогона.
  syncInsecureHost(opts.url, opts.insecure);
  // Этапы анализа: пользователь видит, на чём идёт процесс.
  const sendProgress = (stage: string, detail?: string) => {
    mainWindow?.webContents.send('analyze:progress', { stage, detail, appId: opts.appId });
  };
  // Smoke: appId=smoke-fixture → синтетический v2-анализ (домены, топ-5,
  // хвост) без сервера — проверка вкладки «Оценка» на полных данных.
  if (process.env.QA_SMOKE && opts.appId === 'smoke-fixture') {
    const dom = (score: number, findings: number, word: string, verdict: string) => ({ score, findings, word, verdict });
    return {
      appName: 'Smoke Fixture', appId: 'smoke-fixture', script: 'LOAD * FROM x;',
      summary: {
        score: 10, verdict: 'Критично', forecast: 60, candidates: 217,
        domains: {
          model: dom(44, 20, 'слабо', 'Критично'),
          script: dom(66, 0, 'средне', 'Требует внимания'),
          dash: dom(90, 0, 'отлично', 'Хорошо'),
          expr: dom(70, 3, 'средне', 'Требует внимания'),
          vars: dom(100, 0, 'отлично', 'Отлично'),
          conn: dom(90, 0, 'отлично', 'Хорошо'),
        },
        top: [
          { ruleId: 'R001', title: 'Неиспользуемое поле', severity: 'warning', domain: 'model', count: 2, gain: 20, hasFix: true },
          { ruleId: 'Q002', title: 'Ссылка на несуществующее поле', severity: 'error', domain: 'expr', count: 3, gain: 10, hasFix: false },
        ],
        findings: { total: 227, byCategory: {}, bySeverity: { error: 3, warning: 23, info: 201 }, merged: [], suppressed: [] },
        scoreDetails: { formula: 'smoke' },
      },
      findings: [], patch: { script: '' }, ruleStats: [
        { id: 'R001', domain: 'model', skipped: false },
        { id: 'S002', domain: 'script', skipped: true },
        { id: 'R018', domain: 'dash', skipped: true },
      ],
      dataModel: [],
      // Lineage и схема модели: smoke проверяет «Формирование» на обеих вьюхах.
      lineage: {
        nodes: [
          { id: 'src:lib://d/sales.qvd', kind: 'source', label: 'sales.qvd', depth: 0, sourceKind: 'lib', detail: 'lib://d/sales.qvd' },
          { id: 'tbl:продажи', kind: 'table', label: 'Продажи', depth: 0, stored: true },
          { id: 'tbl:товары', kind: 'table', label: 'Товары', depth: 0 },
        ],
        edges: [{ from: 'src:lib://d/sales.qvd', to: 'tbl:продажи', kind: 'source' }],
        warnings: [],
      },
      schema: {
        asBuilt: {
          tables: [
            {
              name: 'Raw', rows: null, synthetic: false, sourceKind: 'lib', keyFields: [],
              dropped: true, intermediate: true,
              problemsByType: { unusedFields: 1, unusedTable: 0, synthetic: 0, incompleteKeys: 0, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 0 },
              problems: { error: 0, warning: 1, info: 0, total: 1, rules: [{ id: 'R001', severity: 'warning', title: 'Неиспользуемое поле', count: 1 }] },
              fields: [
                { name: 'Код', key: true, incompleteKey: false, unused: false, problems: null },
                { name: 'Коммент', key: false, incompleteKey: false, unused: true, problems: { error: 0, warning: 1, info: 0, total: 1, rules: [{ id: 'R001', severity: 'warning', title: 'Неиспользуемое поле', count: 1 }] } },
              ],
            },
            {
              name: 'Продажи', rows: 1240, synthetic: false, sourceKind: 'lib', keyFields: ['Код'],
              problemsByType: { unusedFields: 1, unusedTable: 0, synthetic: 1, incompleteKeys: 1, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 40 },
              problems: {
                error: 0, warning: 2, info: 1, total: 3, rules: [
                  { id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 },
                  { id: 'R001', severity: 'warning', title: 'Неиспользуемое поле', count: 1 },
                  { id: 'R020', severity: 'info', title: 'Высокая кардинальность', count: 1 },
                ],
              },
              fields: [
                {
                  name: 'Код', key: true, incompleteKey: true, unused: false,
                  problems: { error: 0, warning: 1, info: 0, total: 1, rules: [{ id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 }] },
                },
                { name: 'Сумма', key: false, incompleteKey: false, unused: true, problems: null },
              ],
            },
            {
              name: 'Товары', rows: 320, synthetic: false, sourceKind: 'lib', keyFields: ['Код'],
              problemsByType: { unusedFields: 0, unusedTable: 0, synthetic: 0, incompleteKeys: 0, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 0 },
              problems: null,
              fields: [{ name: 'Код', key: true, incompleteKey: false, unused: false, problems: null }],
            },
          ],
          links: [
            { from: 'raw', to: 'продажи', field: null, kind: 'resident' },
            { from: 'продажи', to: 'товары', field: 'код', kind: '1:1' },
          ],
        },
        final: {
          tables: [
            {
              name: 'Продажи', rows: 1240, synthetic: false, sourceKind: 'lib', keyFields: ['Код'],
              problemsByType: { unusedFields: 1, unusedTable: 0, synthetic: 1, incompleteKeys: 1, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 40 },
              problems: {
                error: 0, warning: 2, info: 1, total: 3, rules: [
                  { id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 },
                  { id: 'R001', severity: 'warning', title: 'Неиспользуемое поле', count: 1 },
                  { id: 'R020', severity: 'info', title: 'Высокая кардинальность', count: 1 },
                ],
              },
              fields: [
                {
                  name: 'Код', key: true, incompleteKey: true, unused: false,
                  problems: { error: 0, warning: 1, info: 0, total: 1, rules: [{ id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 }] },
                },
                { name: 'Сумма', key: false, incompleteKey: false, unused: true, problems: null },
              ],
            },
            {
              name: 'Товары', rows: 320, synthetic: false, sourceKind: 'lib', keyFields: ['Код'],
              problemsByType: { unusedFields: 0, unusedTable: 0, synthetic: 0, incompleteKeys: 0, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 0 },
              problems: null,
              fields: [{ name: 'Код', key: true, incompleteKey: false, unused: false, problems: null }],
            },
          ],
          links: [{ from: 'продажи', to: 'товары', field: 'код', kind: '1:1' }],
        },
        afterFix: {
          tables: [
            {
              name: 'Продажи', rows: 1240, synthetic: false, sourceKind: 'lib', keyFields: ['Код'],
              problemsByType: { unusedFields: 0, unusedTable: 0, synthetic: 1, incompleteKeys: 1, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 0 },
              problems: {
                error: 0, warning: 1, info: 0, total: 1, rules: [
                  { id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 },
                ],
              },
              fields: [
                {
                  name: 'Код', key: true, incompleteKey: true, unused: false,
                  problems: { error: 0, warning: 1, info: 0, total: 1, rules: [{ id: 'R010', severity: 'warning', title: 'Неполный ключ', count: 1 }] },
                },
                { name: 'Сумма', key: false, incompleteKey: false, unused: true, removedByFix: true, problems: null },
              ],
            },
            {
              name: 'Товары', rows: 320, synthetic: false, sourceKind: 'lib', keyFields: ['Код'],
              problemsByType: { unusedFields: 0, unusedTable: 0, synthetic: 0, incompleteKeys: 0, mn: 0, merge: 0, empty: 0, cardinality: 0, errors: 0, overload: 0 },
              problems: null,
              fields: [{ name: 'Код', key: true, incompleteKey: false, unused: false, problems: null }],
            },
          ],
          links: [{ from: 'продажи', to: 'товары', field: 'код', kind: '1:1' }],
        },
        // Совместимость: tables/links = final.
        tables: [],
        links: [],
        meta: {
          notes: [], modelFromScript: false, associationsAvailable: true,
          linkKinds: { '1:1': 'связь один к одному', 'm:n': 'многие ко многим', key: 'связь по ключу' },
          criteria: [
            { id: 'unusedFields', label: 'Неиспользуемые поля', hint: 'R001/R002' },
            { id: 'synthetic', label: 'Синтетические ключи', hint: 'P005/P012' },
          ],
          platform: 'qlik-sense',
          objectsCount: 2,
        },
      },
    } as never;
  }
  sendProgress('connect', 'Подключение к движку');
  const graph = (await extractFromEngine({
    onProgress: (p: { stage: string; detail?: string }) => sendProgress(p.stage, p.detail),
    // Адрес строго под выбранное приложение: в URL из поля может стоять
    // идентификатор другого приложения — открылось бы не то.
    url: appUrl(opts.url, opts.appId),
    appId: opts.appId,
    cookie: opts.cookie,
    xrfKey: opts.xrfKey,
    csrfToken: opts.csrfToken,
    user: opts.user,
    password: opts.password,
    insecure: opts.insecure,
  })) as Record<string, unknown> & { script?: string };
  // Включаемые файлы: скрипт-заглушка «$(Must_Include=…)» раскрывается
  // в полный текст — правила видят реальную логику. Файлы подкладывает
  // пользователь (клон Git-репозитория), ключ — includeKey(path).
  const incOpts = (opts as { includes?: Record<string, string>; repoFolder?: string; gitlab?: Record<string, unknown> });
  const includes = incOpts.includes ?? {};
  const includeNotes: string[] = [];
  if (graph.script) {
    const { resolveIncludes, includeKey, parseIncludeLines } = await import('../../src/extract/includes.js');
    const { decodeText } = await import('../../src/connectors/file.js');
    const map: Record<string, string> = {};
    for (const [path, content] of Object.entries(includes)) {
      map[includeKey(path)] = content as string;
    }
    // Папка репозитория: include-файлы ищутся по имени автоматически.
    const repoFolder = incOpts.repoFolder;
    let cur = graph.script as string;
    // GitLab: индекс .qvs по настроенным папкам — включения читаются сами.
    // Настройки GitLab приходят из UI (вместе с анализом); fallback — файл userData.
    const gitlab = ((incOpts.gitlab ?? null) && Object.keys(incOpts.gitlab!).length)
      ? { ...(await gitlabSettings()), ...incOpts.gitlab }
      : await gitlabSettings();
    if (gitlab.enabled === true && (gitlab.targets as unknown[] | undefined)?.length) {
      const { fetchGitLabIndex, fetchGitLabFileText } = await import('../../src/extract/gitlab.js');
      sendProgress('includes', 'Индекс GitLab…');
      const idx = await fetchGitLabIndex({
        baseUrl: String(gitlab.baseUrl ?? ''),
        ref: String(gitlab.ref ?? 'master'),
        token: String(gitlab.token ?? ''),
        targets: gitlab.targets as { project: string; folder: string }[],
      });
      for (const note of idx.notes) includeNotes.push(`GitLab: ${note}`);
      if (idx.ok) {
        for (const inc of parseIncludeLines(cur)) {
          const file = includeKey(inc.path).split('/').pop() ?? '';
          const hit = idx.index.get(file);
          if (hit && !map[includeKey(inc.path)]) {
            const raw = await fetchGitLabFileText({
              baseUrl: String(gitlab.baseUrl ?? ''), ref: String(gitlab.ref ?? 'master'),
              token: String(gitlab.token ?? ''), projectId: hit.projectId, path: hit.path,
            });
            if (raw.ok) map[includeKey(inc.path)] = raw.content ?? '';
            else includeNotes.push(`GitLab: ${inc.path} → ${raw.note}`);
          }
        }
      }
    }
    if (repoFolder) {
      // Обновляем клон из Git перед анализом: клонирование — один раз,
      // дальше только pull (быстро, без терминала). Сбой сети не мешает:
      // анализируем то, что есть локально.
      try {
        const { execFile } = await import('node:child_process');
        const { promisify } = await import('node:util');
        const { stdout } = await promisify(execFile)('git', ['-C', repoFolder, 'pull', '--ff-only'], { timeout: 20000 });
        if (stdout.trim()) includeNotes.push(`git pull: ${stdout.trim().split('\n')[0].slice(0, 120)}`);
      } catch (err) {
        includeNotes.push(`git pull не выполнен: ${String((err as Error).message ?? err).slice(0, 140)}`);
      }
    }
    const repoFiles = repoFolder ? walkScriptFiles(repoFolder) : [];
    // Пути подключений из QRS: если файл виден с этой машины (общий ресурс),
    // включение читается само — папку репозитория указывать не нужно.
    // QRS доступен и без сертификатов: сессия хаба работает через прокси
    // (/qrs по cookie сессии), сертификаты 4242 — запасной путь.
    const qrsSettings_ = qrsSettings();
    const hubHost = (() => { try { return new URL(opts.url).hostname; } catch { return ''; } })();
    const { fetchQrsConnectionPath } = await import('../../src/extract/qrs.js');
    const cache = new Map<string, { ok: boolean; path?: string; note: string }>();
    const qrsConnection = async (name: string) => {
      if (!cache.has(name)) {
        cache.set(name, await fetchQrsConnectionPath({
          host: hubHost || qrsSettings_?.host || '', name,
          port: qrsSettings_?.port, certPath: qrsSettings_?.certPath,
          keyPath: qrsSettings_?.keyPath,
          cookie: opts.cookie, xrfKey: opts.xrfKey,
        }));
      }
      return cache.get(name)!;
    };
    for (let iter = 0; iter < 6; iter += 1) {
      for (const inc of parseIncludeLines(cur)) {
        const key = includeKey(inc.path);
        if (map[key]) continue;
        // 1) Файл из папки репозитория.
        const file = key.split('/').pop() ?? '';
        const hit = repoFiles.find((f) => f.replace(/\\/g, '/').toLowerCase().endsWith(`/${file}`));
        if (hit) { map[key] = decodeText(readFileSync(hit)); continue; }
        // 2) Путь подключения из QRS: имя коннекции → путь на сервере →
        //    попытка прочитать файл, если путь виден с этой машины.
        if (qrsConnection && inc.path.toLowerCase().startsWith('lib://')) {
          const name = inc.path.slice(6).split('/')[0];
          const q = await qrsConnection(name);
          if (q.ok && q.path) {
            const candidates = [
              `${q.path.replace(/\\/g, '/').replace(/\/+$/, '')}/${file}`,
              `${q.path.replace(/\\+$/, '')}\\${file}`,
            ];
            let read = false;
            for (const candidate of candidates) {
              try {
                if (existsSync(candidate)) { map[key] = decodeText(readFileSync(candidate)); read = true; break; }
              } catch { /* путь недоступен с этой машины */ }
            }
            if (!read) includeNotes.push(`${name} → ${q.path}: путь недоступен с этого компьютера — подключите общий ресурс или укажите папку репозитория`);
          } else {
            includeNotes.push(`${name}: ${q.note}`);
          }
        }
      }
      const merged = resolveIncludes(cur, map);
      if (merged.script === cur) break;
      cur = merged.script;
    }
    const resolvedCount = Object.keys(map).length;
    if (cur !== graph.script) {
      graph.script = cur;
      sendProgress('includes', `Раскрыты включения: ${resolvedCount}`);
    }
    if (includeNotes.length && (graph as { meta?: object }).meta) {
      (graph as { meta: { includeNotes?: string[] } }).meta.includeNotes = includeNotes;
    }
  }
  sendProgress('rules', 'Проверка правил');
  const result = analyze(graph as never, { platform: opts.platform, rules: currentRules() });
  sendProgress('report', 'Формирование отчёта');
  return {
    appName: result.summary.appName,
    appId: result.summary.appId,
    summary: result.summary,
    findings: result.findings,
    suppressed: result.suppressed,
    patch: result.patch,
    ruleStats: result.ruleStats,
    // Паттерны: корень проблемы — одна строка, места внутри.
    patterns: result.patterns,
    patternRules: result.patternRules,
    patternPlaces: result.patternPlaces,
    script: (graph as { script?: string }).script ?? '',
    // Ошибки скрипта по данным сервера — с номером строки.
    scriptErrors: (graph as { meta?: { scriptErrors?: unknown } })?.meta?.scriptErrors ?? [],
    // Модель данных и метаданные — для выгрузки в Excel.
    dataModel: result.dataModel,
    // Перечень выражений — для поиска по выражению.
    expressionIndex: result.expressionIndex,
    // Структура скрипта: разделы, шаги, поток построения, недостижимый код.
    outline: result.outline,
    lineage: result.lineage,
    // Схема модели данных («снежинка») с пометками проблем.
    schema: result.schema,
  };
});

function looksLikeText(filePath: string): boolean {
  try {
    const head = readFileSync(filePath).subarray(0, 4);
    return !(head[0] === 0x50 && head[1] === 0x4b);
  } catch {
    return true;
  }
}

/* ------------------------------ ИИ-слой -------------------------------- */

/**
 * Ключи провайдеров хранятся в зашифрованном виде (safeStorage) — так же,
 * как сессионная cookie хаба. В renderer ключи не попадают: renderer видит
 * только признак «ключ задан» и маскированное значение.
 */
const AI_KEYS_FILE = 'ai-keys.bin';
/** Настройки ИИ (провайдер, лимиты, режим конфиденциальности) — обычный JSON. */
const AI_CONFIG_FILE = 'ai-config.json';
/** Настройки репозитория QRS: путь к сертификату — на этой машине. */
const QRS_CONFIG_FILE = 'qrs-config.json';
/** Настройки GitLab (адрес, папки) — для авто-раскрытия включений. */
const GITLAB_CONFIG_FILE = 'gitlab-config.json';
/** Токен GitLab — зашифрованно (safeStorage). */
const GITLAB_TOKEN_FILE = 'gitlab-token.bin';
const GITHUB_SYNC_CONFIG_FILE = 'github-sync.json';
const GITHUB_SYNC_TOKEN_FILE = 'github-sync-token.bin';

function githubSyncConfigPath(): string {
  return resolve(app.getPath('userData'), GITHUB_SYNC_CONFIG_FILE);
}
function readGithubSyncConfig(): Record<string, unknown> {
  const file = githubSyncConfigPath();
  if (!existsSync(file)) return { baseUrl: 'https://api.github.com', ref: 'main' };
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return { baseUrl: 'https://api.github.com', ref: 'main' };
  }
}
async function loadGithubSyncToken(): Promise<string> {
  const file = resolve(app.getPath('userData'), GITHUB_SYNC_TOKEN_FILE);
  if (!existsSync(file)) return '';
  try {
    const { result } = await safeStorage.decryptStringAsync(readFileSync(file));
    return String(result ?? '').trim();
  } catch {
    return '';
  }
}
async function saveGithubSyncToken(token: string): Promise<void> {
  const file = resolve(app.getPath('userData'), GITHUB_SYNC_TOKEN_FILE);
  const clean = String(token ?? '').trim();
  if (!clean) {
    if (existsSync(file)) rmSync(file);
    return;
  }
  writeFileSync(file, await safeStorage.encryptStringAsync(clean));
}

function aiKeysPath(): string {
  return resolve(app.getPath('userData'), AI_KEYS_FILE);
}

function aiConfigPath(): string {
  return resolve(app.getPath('userData'), AI_CONFIG_FILE);
}

function qrsConfigPath(): string {
  return resolve(app.getPath('userData'), QRS_CONFIG_FILE);
}

/** Читает настройки репозитория QRS (битый файл — пустые настройки). */
function readQrsConfig(): Record<string, unknown> {
  const file = qrsConfigPath();
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

/** Сохраняет настройки репозитория QRS. */
function writeQrsConfig(config: Record<string, unknown>): void {
  const file = qrsConfigPath();
  writeFileSync(file, `${JSON.stringify(config ?? {}, null, 2)}\n`, 'utf8');
}

/** Итоговые настройки репозитория: файл приложения + переменные окружения. */
function qrsSettings(): ReturnType<typeof resolveQrs> {
  return resolveQrs({}, { qrs: readQrsConfig() });
}

/** Читает настройки GitLab (битый файл — дефолт). */
function readGitlabConfig(): Record<string, unknown> {
  const file = resolve(app.getPath('userData'), GITLAB_CONFIG_FILE);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

/** Сохраняет настройки GitLab. */
function writeGitlabConfig(config: Record<string, unknown>): void {
  const file = resolve(app.getPath('userData'), GITLAB_CONFIG_FILE);
  writeFileSync(file, `${JSON.stringify(config ?? {}, null, 2)}\n`, 'utf8');
}

/** Читает токен GitLab (зашифрованный). */
async function loadGitlabToken(): Promise<string> {
  const file = resolve(app.getPath('userData'), GITLAB_TOKEN_FILE);
  if (!existsSync(file)) return '';
  try {
    const { result } = await safeStorage.decryptStringAsync(readFileSync(file));
    return String(result ?? '').trim();
  } catch {
    return '';
  }
}

/** Сохраняет токен GitLab (зашифрованный). Пустая строка — удалить. */
async function saveGitlabToken(token: string): Promise<void> {
  const file = resolve(app.getPath('userData'), GITLAB_TOKEN_FILE);
  const clean = String(token ?? '').trim();
  if (!clean) {
    if (existsSync(file)) rmSync(file);
    return;
  }
  writeFileSync(file, await safeStorage.encryptStringAsync(clean));
}

/** Эффективные настройки GitLab для анализа. */
async function gitlabSettings(): Promise<Record<string, unknown>> {
  const cfg = readGitlabConfig();
  const token = await loadGitlabToken();
  return { ...cfg, token: token || undefined, enabled: cfg.enabled === true };
}

/** Читает ключи провайдеров из зашифрованного файла. */
async function loadAiKeys(): Promise<Record<string, string>> {
  const file = aiKeysPath();
  if (!existsSync(file)) return {};
  try {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(readFileSync(file));
    const keys = JSON.parse(result) as Record<string, string>;
    // Ключ хранения мог быть ротирован — перешифровываем файл новым ключом.
    if (shouldReEncrypt) {
      writeFileSync(file, await safeStorage.encryptStringAsync(result));
    }
    return keys ?? {};
  } catch {
    return {};
  }
}

/** Сохраняет ключи провайдеров в зашифрованном виде. */
async function saveAiKeys(keys: Record<string, string>): Promise<void> {
  const clean: Record<string, string> = {};
  for (const [id, value] of Object.entries(keys ?? {})) {
    if (value && String(value).trim()) clean[id] = String(value).trim();
  }
  const file = aiKeysPath();
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, await safeStorage.encryptStringAsync(JSON.stringify(clean)));
  renameSync(tmp, file);
}

/** Читает настройки ИИ из файла (битый файл — значения по умолчанию). */
function readAiConfig(): Record<string, unknown> {
  const file = aiConfigPath();
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

/** Сохраняет настройки ИИ в файл. */
function writeAiConfig(config: Record<string, unknown>): void {
  const file = aiConfigPath();
  writeFileSync(file, `${JSON.stringify(config ?? {}, null, 2)}\n`, 'utf8');
}

/**
 * Итоговые настройки ИИ: файл приложения + переменные окружения + умолчания.
 */
function aiSettings(): ReturnType<typeof resolveAi> {
  const saved = readAiConfig();
  return resolveAi({}, { ai: saved });
}

/** Какие провайдеры настроены — без самих ключей. */
ipcMain.handle('core:ai-status', async () => {
  const settings = aiSettings();
  const keys = await loadAiKeys();
  const providers = Object.entries(PROVIDERS).map(([id, p]) => ({
    id,
    label: p.label,
    model: settings.providers?.[id]?.model ?? p.model,
    baseUrl: settings.providers?.[id]?.baseUrl ?? p.baseUrl,
    external: p.external,
    needsKey: p.needsKey,
    // Ключ задан? В интерфейс попадает только факт, не значение.
    hasKey: Boolean(keys[id] ?? process.env[p.apiKeyEnv ?? '']),
    // Для локального провайдера ключ не нужен.
    keyRequired: p.needsKey && !keys[id] && !process.env[p.apiKeyEnv ?? ''],
  }));
  return {
    providers,
    provider: settings.provider,
    fallback: settings.fallback,
    // Переопределения модели/адреса (для ключа подписки Coding Plan).
    overrides: settings.providers ?? {},
    // Итоговая цепочка: её реально обходит запрос при сбое основного.
    chain: providerChain(settings.provider, settings.fallback),
    // Цепочка, в которой есть хотя бы один готовый к работе провайдер:
    // без ключа запрос уйдёт в никуда.
    readyChain: providerChain(settings.provider, settings.fallback)
      .filter((id) => !PROVIDERS[id].needsKey || keys[id] || process.env[PROVIDERS[id].apiKeyEnv ?? '']),
    sensitive: settings.sensitive,
    limits: settings.limits,
    maxSummaryChars: settings.maxSummaryChars,
  };
});

/** Сохранение настроек ИИ: провайдер, лимиты, режим конфиденциальности. */
/** Выбор папки репозитория (для авто-раскрытия включений). */
ipcMain.handle('core:pick-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow!, {
    title: 'Папка клона репозитория скриптов',
    properties: ['openDirectory'],
  });
  return res.canceled ? null : res.filePaths[0];
});

/** Рекурсивный список файлов папки (расширения скриптов, глубина 8). */
function walkScriptFiles(dir: string, depth = 0): string[] {
  if (depth > 8) return [];
  const out: string[] = [];
  let entries: Dirent[];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  for (const e of entries) {
    const full = resolve(dir, e.name);
    if (e.isDirectory()) out.push(...walkScriptFiles(full, depth + 1));
    else if (/\.(qvs|txt|qvsx)$/i.test(e.name)) out.push(full);
  }
  return out;
}

/** Настройки GitLab: конфиг + факт наличия токена (значение не отдаётся). */
/** Сверка скрипта приложения с эталоном в GitLab (PLAN этап 5, L013):
 *  файл ищется по имени приложения в настроенных папках, сравнение —
 *  построчное, статусы sync/drift/missing/unknown. */
ipcMain.handle('core:github-sync-config-get', async () => {
  const cfg = readGithubSyncConfig();
  const token = await loadGithubSyncToken();
  return { ...cfg, token: token || undefined };
});

ipcMain.handle('core:github-sync-config-save', async (_e, payload: Record<string, unknown>) => {
  const clean = {
    baseUrl: String(payload.baseUrl ?? 'https://api.github.com').trim() || 'https://api.github.com',
    owner: String(payload.owner ?? '').trim(),
    repo: String(payload.repo ?? '').trim(),
    ref: String(payload.ref ?? 'main').trim() || 'main',
  };
  const path = githubSyncConfigPath();
  writeFileSync(path, JSON.stringify(clean, null, 2));
  if (typeof payload.token === 'string') await saveGithubSyncToken(payload.token);
  const token = await loadGithubSyncToken();
  return { path, config: clean, token: token || undefined };
});

/** Сверка с GitHub: эталон ищется по имени приложения в дереве репозитория. */
ipcMain.handle('core:github-sync-check', async (_e, payload: {
  appName: string; script: string; path?: string;
}) => {
  const appName = String(payload?.appName ?? '');
  try {
    const cfg = readGithubSyncConfig();
    const owner = String(cfg.owner ?? '').trim();
    const repo = String(cfg.repo ?? '').trim();
    if (!owner || !repo) {
      return { ok: false, status: 'unknown', note: 'GitHub не настроен — укажите owner/repo в карточке «Сверка с GitHub».' };
    }
    const { fetchGitHubTree, fetchGitHubFileText, findGitHubFile } = await import('../../src/verify/github-sync.js');
    const { compareScripts } = await import('../../src/verify/gitlab-sync.js');
    const token = await loadGithubSyncToken();
    const gh = { baseUrl: String(cfg.baseUrl ?? ''), owner, repo, ref: String(cfg.ref ?? 'main'), token };
    const manual = String(payload.path ?? '').trim();
    let hit: { file: string } | null = null;
    if (manual) {
      // Путь задан вручную: эталон ищем по нему, без поиска по имени приложения.
      hit = { file: manual.replace(/^\/+/, '') };
    } else {
      const tree = await fetchGitHubTree(gh);
      if (!tree.ok) return { ok: false, status: 'unknown', note: tree.notes.join('; ') };
      hit = findGitHubFile(tree.paths, appName);
      if (!hit) {
        return { ok: true, status: 'missing', note: `Файл «${appName}.qvs» не найден в репозитории ${owner}/${repo} — задайте путь вручную.` };
      }
    }
    const raw = await fetchGitHubFileText({ ...gh, path: hit.file });
    if (!raw.ok) return { ok: false, status: 'unknown', note: raw.note ?? 'Файл GitHub не прочитан' };
    const cmp = compareScripts(payload?.script ?? '', raw.content ?? '');
    return { ok: true, status: cmp.status, file: hit.file, diff: cmp.diff, diffLines: cmp.diffLines, truncated: cmp.truncated };
  } catch (err) {
    return { ok: false, status: 'unknown', note: String((err as Error).message ?? err).slice(0, 200) };
  }
});

ipcMain.handle('core:gitlab-sync-check', async (_e, payload: {
  appName: string; script: string; path?: string;
}) => {
  const appName = String(payload?.appName ?? '');
  try {
    const gitlab = await gitlabSettings();
    if (gitlab.enabled !== true || !(gitlab.targets as unknown[] | undefined)?.length) {
      return { ok: false, status: 'unknown', note: 'GitLab не настроен — включите карточку «GitLab — включаемые файлы» на вкладке «Подключение».' };
    }
    const { fetchGitLabIndex, fetchGitLabFileText } = await import('../../src/extract/gitlab.js');
    const { findGitLabFile, compareScripts } = await import('../../src/verify/gitlab-sync.js');
    const manual = String(payload.path ?? '').trim();
    const targets = gitlab.targets as { project: string; folder: string }[];
    let hit: { projectId: string; path: string } | null = null;
    let manualRaw: { ok: boolean; content?: string; note?: string } | null = null;
    if (manual) {
      // Путь задан вручную: читаем его в каждом настроенном проекте,
      // пока один не ответит содержимым (fetchGitLabFileText = и проба, и чтение).
      const wanted = manual.replace(/^\/+/, '').toLowerCase();
      for (const t of targets) {
        const probe = await fetchGitLabFileText({
          baseUrl: String(gitlab.baseUrl ?? ''),
          ref: String(gitlab.ref ?? 'master'),
          token: String(gitlab.token ?? ''),
          projectId: t.project,
          path: wanted,
        });
        if (probe.ok) { hit = { projectId: t.project, path: wanted }; manualRaw = probe; break; }
      }
      if (!hit) {
        return { ok: true, status: 'missing', note: `Файл по пути «${manual}» не найден ни в одном настроенном проекте GitLab.` };
      }
    } else {
      const idx = await fetchGitLabIndex({
        baseUrl: String(gitlab.baseUrl ?? ''),
        ref: String(gitlab.ref ?? 'master'),
        token: String(gitlab.token ?? ''),
        targets,
      });
      if (!idx.ok) return { ok: false, status: 'unknown', note: idx.notes.join('; ') || 'Индекс GitLab пуст' };
      hit = findGitLabFile(idx.index, appName);
      if (!hit) {
        return { ok: true, status: 'missing', note: `Файл «${appName}.qvs» не найден в настроенных папках GitLab — задайте путь вручную.` };
      }
    }
    const raw = manualRaw ?? await fetchGitLabFileText({
      baseUrl: String(gitlab.baseUrl ?? ''),
      ref: String(gitlab.ref ?? 'master'),
      token: String(gitlab.token ?? ''),
      projectId: hit.projectId,
      path: hit.path,
    });
    if (!raw.ok) return { ok: false, status: 'unknown', note: raw.note ?? 'Файл GitLab не прочитан' };
    const cmp = compareScripts(payload?.script ?? '', raw.content ?? '');
    return { ok: true, status: cmp.status, file: hit.path, diff: cmp.diff, diffLines: cmp.diffLines, truncated: cmp.truncated };
  } catch (err) {
    return { ok: false, status: 'unknown', note: String((err as Error).message ?? err).slice(0, 200) };
  }
});

ipcMain.handle('core:gitlab-config-get', async () => {
  const cfg = readGitlabConfig();
  const token = await loadGitlabToken();
  return { ...cfg, hasToken: Boolean(token) };
});

/** Сохранение настроек GitLab + токен (пустой токен удаляет). */
ipcMain.handle('core:gitlab-config-save', async (_e, payload: Record<string, unknown>) => {
  const cfg: Record<string, unknown> = {};
  if (typeof payload.baseUrl === 'string' && payload.baseUrl.trim()) cfg.baseUrl = payload.baseUrl.trim();
  if (typeof payload.ref === 'string' && payload.ref.trim()) cfg.ref = payload.ref.trim();
  if (Array.isArray(payload.targets)) {
    cfg.targets = (payload.targets as unknown[])
      .map((t) => {
        const x = t as { project?: string; folder?: string };
        return { project: String(x.project ?? '').trim(), folder: String(x.folder ?? '').trim() };
      })
      .filter((t) => t.project && t.folder)
      .slice(0, 20);
  }
  // enabled меняется только явным значением; отсутствие поля не выключает.
  if (typeof payload.enabled === 'boolean') cfg.enabled = payload.enabled === true;
  writeGitlabConfig(cfg);
  if (typeof payload.token === 'string') await saveGitlabToken(payload.token);
  const token = await loadGitlabToken();
  return { ...cfg, hasToken: Boolean(token) };
});

/** Чтение текстового файла включения (utf8 с BOM/cp1251-fallback). */
ipcMain.handle('core:read-text-file', async (_e, path: string) => {
  const { decodeText } = await import('../../src/connectors/file.js');
  return decodeText(readFileSync(resolve(path)));
});

ipcMain.handle('core:ai-settings-save', (_e, payload: Record<string, unknown>) => {
  const current = readAiConfig();
  writeAiConfig({ ...current, ...(payload ?? {}) });
  return true;
});

/** Сохранение ключей провайдеров (в зашифрованном виде). */
ipcMain.handle('core:ai-keys-save', async (_e, payload: Record<string, string>) => {
  const keys = await loadAiKeys();
  // Ключи сохраняются для всех провайдеров, которым ключ вообще нужен:
  // жёсткий список из двух имён терял ключи остальных.
  for (const id of Object.keys(PROVIDERS)) {
    if (!PROVIDERS[id].needsKey) continue;
    const value = payload?.[id];
    // Пустая строка значит «ключ удалить», а отсутствие поля — «не трогать»:
    // иначе сохранение одного ключа затирало бы второй.
    if (typeof value !== 'string') continue;
    if (value.trim()) keys[id] = value.trim();
    else delete keys[id];
  }
  await saveAiKeys(keys);
  return true;
});

/** Удаление всех ключей провайдеров. */
ipcMain.handle('core:ai-keys-clear', async () => {
  const file = aiKeysPath();
  if (existsSync(file)) rmSync(file);
  return true;
});

/** Текущий запрос ИИ — его можно отменить. */
let aiChatAbort: AbortController | null = null;
let aiRefactorAbort: AbortController | null = null;

/** Отмена текущего запроса ИИ. */
ipcMain.handle('core:ai-cancel', () => {
  aiChatAbort?.abort();
  aiChatAbort = null;
  aiRefactorAbort?.abort();
  aiRefactorAbort = null;
  return true;
});

/**
 * Фактический промпт, который уйдёт модели.
 *
 * Собирается в том же месте и по тем же правилам, что и реальный запрос:
 * та же сводка, то же обезличивание, тот же провайдер. Пользователь видит
 * ровно то, что отправится, и может поправить текст перед отправкой.
 */
ipcMain.handle('core:ai-prompt', async (_e, payload: {
  question?: string;
  app?: { id?: string; title?: string; owner?: string; platform?: string };
  summary?: unknown;
  runs?: unknown[];
  comparison?: unknown;
  focus?: { ruleId?: string; title?: string; target?: string; message?: string; severity?: string; recommendation?: string; line?: number | null } | null;
  history?: { role?: string; content?: string }[];
  promptOverride?: { system?: string; user?: string } | null;
}) => {
  const settings = aiSettings();
  const focus = payload?.focus ?? null;
  const summaryData = (payload?.summary ?? {}) as Record<string, unknown>;
  const findings = Array.isArray(summaryData.findings) ? summaryData.findings : [];
  try {
    const preview = buildPromptPreview(payload?.question ?? '', {
      analysis: {
        summary: (summaryData.summary ?? {}) as never,
        findings: findings as never[],
      },
      runs: (payload?.runs ?? []) as never[],
      comparison: (payload?.comparison ?? null) as never,
      app: payload?.app ?? {},
      maxChars: settings.maxSummaryChars,
      focus: focus as never,
    }, {
      provider: settings.provider,
      fallback: settings.fallback,
      sensitive: settings.sensitive,
      providers: settings.providers as Record<string, { baseUrl?: string; model?: string }>,
      history: (payload?.history ?? []).map((m) => ({
        role: m?.role === 'assistant' ? 'assistant' : 'user',
        content: String(m?.content ?? ''),
      })).filter((m) => m.content.trim()),
      override: payload?.promptOverride ?? null,
    });
    return { ok: true, ...preview };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: maskSecrets(message) };
  }
});

/**
 * Вопрос к ИИ по результатам анализа.
 * Вопрос к ИИ по результатам анализа.
 *
 * Renderer присылает вопрос и контекст (сводку находок, историю прогонов).
 * Наружу к провайдеру уходит агрегированная сводка, а не сырой анализ.
 */
/**
 * Вопрос к ИИ по результатам анализа.
 *
 * Renderer присылает вопрос и контекст (сводку находок, историю прогонов).
 * Наружу к провайдеру уходит агрегированная сводка, а не сырой анализ.
 */
ipcMain.handle('core:ai-ask', async (_e, payload: {
  question?: string;
  app?: { id?: string; title?: string; owner?: string; platform?: string };
  summary?: unknown;
  runs?: unknown[];
  comparison?: unknown;
  focus?: { ruleId?: string; title?: string; target?: string; message?: string; severity?: string; recommendation?: string; line?: number | null } | null;
  history?: { role?: string; content?: string }[];
  promptOverride?: { system?: string; user?: string } | null;
}) => {
  const settings = aiSettings();
  const keys = await loadAiKeys();
  const apiKeys: Record<string, string> = { ...keys };
  // Ключ из окружения имеет приоритет над сохранённым в приложении.
  for (const [id, p] of Object.entries(PROVIDERS)) {
    const fromEnv = p.apiKeyEnv ? process.env[p.apiKeyEnv] : undefined;
    if (fromEnv) apiKeys[id] = fromEnv;
  }

  aiChatAbort?.abort();
  aiChatAbort = new AbortController();
  const controller = aiChatAbort;

  // Фокус находки: точечный вопрос добавляет в сводку одну находку.
  const focus = payload?.focus ?? null;
  const summaryData = (payload?.summary ?? {}) as Record<string, unknown>;
  const findings = Array.isArray(summaryData.findings) ? summaryData.findings : [];

  try {
    const result = await aiAnalyze(payload?.question ?? '', {
      analysis: {
        summary: (summaryData.summary ?? {}) as never,
        findings: findings as never[],
      },
      runs: (payload?.runs ?? []) as never[],
      comparison: (payload?.comparison ?? null) as never,
      app: payload?.app ?? {},
      maxChars: settings.maxSummaryChars,
      focus: focus as never,
    }, {
      provider: settings.provider,
      fallback: settings.fallback,
      apiKeys,
      sensitive: settings.sensitive,
      providers: settings.providers as Record<string, { baseUrl?: string; model?: string }>,
      limits: settings.limits,
      statePath: resolve(app.getPath('userData'), 'ai-state.json'),
      signal: controller.signal,
      // История диалога: без неё ответы повторяют друг друга.
      history: (payload?.history ?? []).map((m) => ({
        role: m?.role === 'assistant' ? 'assistant' : 'user',
        content: String(m?.content ?? ''),
      })).filter((m) => m.content.trim()),
      // Правка промпта из интерфейса: уходит вместо штатного текста.
      override: payload?.promptOverride ?? null,
      onEvent: (event: { type?: string; message?: string; provider?: string }) => {
        mainWindow?.webContents.send('ai:event', event);
      },
    });

    // Точечный вопрос: находка, о которой спросили, добавляется к ответу.
    const answer = focus
      ? `${result.text}\n\n— по находке ${focus.ruleId ?? ''}${focus.target ? ` (${focus.target})` : ''}`
      : result.text;

    return {
      ok: true,
      text: answer,
      provider: result.provider,
      model: result.model,
      truncated: result.truncated,
      redacted: result.redacted,
      cached: result.cached,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Код и провайдер — чтобы интерфейс показал настоящую причину сбоя,
    // а не «неизвестная ошибка».
    const code = err instanceof AiError ? err.code : null;
    const provider = err instanceof AiError ? err.provider : null;
    return { ok: false, error: maskSecrets(message), code, provider };
  } finally {
    if (aiChatAbort === controller) aiChatAbort = null;
    if (aiRefactorAbort === controller) aiRefactorAbort = null;
  }
});

/**
 * ИИ-рефакторинг скрипта загрузки (вкладка «Улучшенный скрипт», opt-in).
 *
 * В запрос уходит сам скрипт — это осознанное отличие от чата, где наружу
 * уходит только агрегированная сводка. Вкладка предупреждает об этом перед
 * отправкой; в режиме конфиденциальности запрос пойдёт только локальной
 * модели. Ответ никогда не применяется автоматически.
 */
ipcMain.handle('core:ai-refactor', async (_e, payload: {
  script?: string;
  findings?: unknown[];
  appName?: string;
}) => {
  const settings = aiSettings();
  const keys = await loadAiKeys();
  const apiKeys: Record<string, string> = { ...keys };
  for (const [id, p] of Object.entries(PROVIDERS)) {
    const fromEnv = p.apiKeyEnv ? process.env[p.apiKeyEnv] : undefined;
    if (fromEnv) apiKeys[id] = fromEnv;
  }

  aiRefactorAbort?.abort();
  aiRefactorAbort = new AbortController();
  const controller = aiRefactorAbort;

  try {
    const result = await refactorScript({
      script: String(payload?.script ?? ''),
      findings: (payload?.findings ?? []) as never[],
      appName: payload?.appName ?? '',
    }, {
      provider: settings.provider,
      fallback: settings.fallback,
      apiKeys,
      sensitive: settings.sensitive,
      providers: settings.providers as Record<string, { baseUrl?: string; model?: string }>,
      limits: settings.limits,
      statePath: resolve(app.getPath('userData'), 'ai-state.json'),
      signal: controller.signal,
      onEvent: (event: { type?: string; message?: string; provider?: string }) => {
        mainWindow?.webContents.send('ai:event', event);
      },
    });
    return {
      ok: true,
      script: result.script,
      commentary: result.commentary,
      provider: result.provider,
      model: result.model,
      truncated: result.truncated,
      redacted: result.redacted,
      cached: result.cached,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const code = err instanceof AiError ? err.code : null;
    const provider = err instanceof AiError ? err.provider : null;
    return { ok: false, error: maskSecrets(message), code, provider };
  } finally {
    if (aiChatAbort === controller) aiChatAbort = null;
    if (aiRefactorAbort === controller) aiRefactorAbort = null;
  }
});
