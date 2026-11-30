/**
 * JUnit XML для CI (PLAN этап 5): находки анализа в формате JUnit,
 * который понимают GitLab CI / Jenkins / Azure DevOps.
 *
 * testsuite = приложение; testcase = правило каталога:
 *   failure  — правило нарушилось (в находках);
 *   skipped  — правило не выполнено (недостаточно данных / выключено);
 *   passed   — правило проверено, нарушений нет.
 *
 * Уровень провала для CLI (--fail-on): shouldFail(severityCounts, level).
 */

/** XML-экранирование текста. */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** CDATA-безопасный текст для тела failure. */
function cdata(s) {
  return `<![CDATA[${String(s ?? '').replace(/]]>/g, ']]&gt;')}]]>`;
}

/**
 * JUnit XML по находкам приложения.
 * @param {object} opts
 * @param {string} opts.appName — имя приложения (testsuite name)
 * @param {Array<object>} opts.findings — находки (с ruleId/severity/message/recommendation/count)
 * @param {Array<object>} [opts.ruleStats] — каталог правил: для passed/skipped testcase
 * @returns {string} XML
 */
export function buildJUnitXml(opts = {}) {
  const appName = String(opts.appName ?? 'app');
  const findings = Array.isArray(opts.findings) ? opts.findings : [];
  const ruleStats = Array.isArray(opts.ruleStats) ? opts.ruleStats : [];

  const cases = [];
  // Находки: по одной testcase на запись (дедуплицированную).
  const seen = new Set();
  let failures = 0;
  for (const f of findings) {
    const key = `${f.ruleId}|${f.target?.kind ?? ''}|${f.target?.name ?? ''}|${f.message ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    failures += 1;
    const name = `${f.ruleId}: ${f.title ?? 'находка'}`;
    const body = [
      f.message,
      f.recommendation ? `Рекомендация: ${f.recommendation}` : '',
      f.tables?.length ? `Таблицы: ${f.tables.join(', ')}` : '',
    ].filter(Boolean).join('\n');
    cases.push(
      `    <testcase name="${esc(name)}" classname="${esc(f.domain ?? f.category ?? '')}">\n`
      + `      <failure message="${esc(f.message ?? '')}" type="${esc(f.severity ?? 'warning')}">\n`
      + `        ${cdata(body)}\n`
      + `      </failure>\n`
      + `    </testcase>`,
    );
  }
  // Правила без находок: passed / skipped — чтобы CI показывал полноту прогона.
  for (const r of ruleStats) {
    if (findings.some((f) => f.ruleId === r.id)) continue;
    if (r.skipped) {
      cases.push(
        `    <testcase name="${esc(`${r.id}: ${r.title}`)}" classname="${esc(r.domain ?? r.category ?? '')}">\n`
        + `      <skipped message="${esc(r.note ?? 'правило не выполнено')}" />\n`
        + `    </testcase>`,
      );
    } else {
      cases.push(
        `    <testcase name="${esc(`${r.id}: ${r.title}`)}" classname="${esc(r.domain ?? r.category ?? '')}" />\n`,
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="qlik-analyzer: ${esc(appName)}">`,
    `  <testsuite name="${esc(appName)}" tests="${cases.length}" failures="${failures}">`,
    ...cases,
    '  </testsuite>',
    '</testsuites>',
    '',
  ].join('\n');
}

/**
 * Превышает ли набор находок порог провала CLI (--fail-on).
 * @param {{ error: number, warning: number, info: number }} bySeverity
 * @param {string} [level] — 'none' (по умолчанию) | 'error' | 'warning' | 'info'
 * @returns {boolean}
 */
export function shouldFail(bySeverity, level = 'none') {
  const s = bySeverity ?? {};
  if (level === 'error') return (s.error ?? 0) > 0;
  if (level === 'warning') return (s.error ?? 0) > 0 || (s.warning ?? 0) > 0;
  if (level === 'info') return (s.error ?? 0) > 0 || (s.warning ?? 0) > 0 || (s.info ?? 0) > 0;
  return false;
}

/**
 * JUnit XML пакетного прогона (CLI analyze-all): один корень, на каждое
 * приложение — свой testsuite (собран из buildJUnitXml без шапки и корня).
 * @param {Array<{appName?: string, title?: string, appId?: string,
 *   findings?: object[], ruleStats?: object[]}>} results
 * @returns {string} XML
 */
export function buildJUnitBatchXml(results) {
  const list = Array.isArray(results) ? results : [];
  const parts = list.map((r) => buildJUnitXml({
    appName: r?.appName ?? r?.title ?? r?.appId ?? 'app',
    findings: r?.findings,
    ruleStats: r?.ruleStats,
  }));
  const attr = (x, name) => Number(new RegExp(`${name}="(\\d+)"`).exec(x)?.[1] ?? 0);
  const tests = parts.reduce((n, x) => n + attr(x, 'tests'), 0);
  const failures = parts.reduce((n, x) => n + attr(x, 'failures'), 0);
  const suites = parts.map((x) => x.split('\n').slice(2, -2).join('\n'));
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="qlik-analyzer: batch (${list.length} apps)" tests="${tests}" failures="${failures}">`,
    ...suites,
    '</testsuites>',
    '',
  ].join('\n');
}
