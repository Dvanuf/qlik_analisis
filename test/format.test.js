/**
 * Форматирование скрипта: отступы управляющих конструкций, чистка пробелов.
 *
 * Главная гарантия (этап 6): форматтер не меняет смысл скрипта. Её проверяет
 * independent-функция meaningOf — собственный разбор «код без комментариев
 * и пробелов», не использующий внутренности форматтера.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatScript, formatScriptDetailed, formatScriptSections, splitScriptSections, formatRulesDoc, MAX_PROTECT_LINES } from '../src/script/format.js';

/**
 * Смысл скрипта одним текстом: убраны комментарии и все пробелы вне строк
 * и [скобок]; вне строк и скобок регистр не важен. Строки и [скобки]
 * передаются как есть — поэтому виден и разрыв имени в [скобках], и
 * сворачивание INLINE-таблицы в одну строку.
 */
function meaningOf(src) {
  const s = String(src ?? '').replace(/\r\n?/g, '\n');
  let out = '';
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { while (i < n && s[i] !== '\n') i += 1; continue; }
    if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e === -1 ? n : e + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      let j = i + 1;
      while (j < n) {
        if (s[j] === q) { if (s[j + 1] === q) { j += 2; continue; } j += 1; break; }
        j += 1;
      }
      out += s.slice(i, j);
      i = j;
      continue;
    }
    if (c === '[') { const e = s.indexOf(']', i + 1); const j = e === -1 ? n : e + 1; out += s.slice(i, j); i = j; continue; }
    if (/\s/.test(c)) { i += 1; continue; }
    out += c.toLowerCase();
    i += 1;
  }
  return out;
}

/** Форматтер сохранил смысл — иначе тест падает с указанием, на каком скрипте. */
function assertSameMeaning(src, what) {
  const r = formatScriptDetailed(src, {});
  assert.equal(meaningOf(r.script), meaningOf(src), `${what}: форматтер изменил смысл скрипта`);
  return r;
}

test('formatScript: вложенность SUB/FOR/IF и обратный выход', () => {
  const src = [
    'SUB Load(Path)',
    'FOR i = 0 TO 10',
    'IF i > 2 THEN',
    'LOAD * FROM x;',
    'ELSE',
    'LOAD 1 FROM y;',
    'END IF',
    'NEXT',
    'END SUB',
  ].join('\n');
  const out = formatScript(src).split('\n');
  assert.equal(out[0], 'SUB Load(Path)');
  assert.equal(out[1], '    FOR i = 0 TO 10');
  assert.equal(out[2], '        IF i > 2 THEN');
  assert.equal(out[3], '            LOAD * FROM x;');
  assert.equal(out[4], '        ELSE');
  assert.equal(out[5], '            LOAD 1 FROM y;');
  assert.equal(out[6], '        END IF');
  assert.equal(out[7], '    NEXT');
  assert.equal(out[8], 'END SUB');
});

test('formatScript: однострочный IF ... THEN не уходит вглубь', () => {
  const out = formatScript('If a > 1 then LOAD 1;').split('\n');
  assert.deepEqual(out, ['If a > 1 then LOAD 1;']);
});

test('formatScript: чистка пробелов и пустых строк', () => {
  // Не-LOAD текст: чистка пробелов, запятая вплотную, пустые строки схлопнуты.
  const out = formatScript('LET a = 1 ,  2 ;   \n\n\n\nLET b = 3;').split('\n');
  assert.deepEqual(out, ['LET a = 1, 2 ;', '', 'LET b = 3;']);
});

test('formatScript: строки в кавычках не перекошены по содержимому', () => {
  // Ключевое слово внутри строки не должно влиять на отступ.
  const out = formatScript("SET vMsg='for next end sub';\nLOAD 1;").split('\n');
  assert.deepEqual(out, ["SET vMsg='for next end sub';", 'LOAD 1;']);
});

test('formatScript: SWITCH/CASE', () => {
  const out = formatScript('SWITCH x\nCASE 1\nLOAD 1;\nEND SWITCH').split('\n');
  assert.deepEqual(out, ['SWITCH x', '    CASE 1', '        LOAD 1;', 'END SWITCH']);
});

test('formatScript: настраиваемый отступ (2 пробела)', () => {
  const out = formatScript('SUB A\nLOAD 1;\nEND SUB', { indent: 2 }).split('\n');
  assert.equal(out[1], '  LOAD 1;');
});

test('formatScript: cleanSpaces=false сохраняет пробелы', () => {
  const out = formatScript('LET a = 1 ,  2   ;', { cleanSpaces: false });
  assert.equal(out, 'LET a = 1 ,  2   ;');
});

test('formatScript: alignAs выравнивает алиасы колонкой в ряду', () => {
  const src = 'LOAD\n    Сумма as [Сумма],\n    Количество as [Кол-во],\n    Дата as [Дата]';
  const out = formatScript(src, { alignAs: true }).split('\n');
  const at = (i) => out[i].indexOf(' as ');
  assert.ok(at(1) === at(2) && at(2) === at(3), `алиасы не в колонке: ${JSON.stringify(out)}`);
  // без alignAs — не выравниваются
  const plain = formatScript(src).split('\n');
  assert.ok(plain[1].indexOf(' as ') !== plain[2].indexOf(' as '));
});

test('formatScript: extraBlocks открывают блок как конструкция', () => {
  const out = formatScript('TRACEMSG x\nLOAD 1;', { extraBlocks: ['TRACEMSG'] }).split('\n');
  assert.equal(out[1], '    LOAD 1;');
  // без extraBlocks — обычная строка
  const plain = formatScript('TRACEMSG x\nLOAD 1;').split('\n');
  assert.equal(plain[1], 'LOAD 1;');
});

test('formatRulesDoc: описание из текущих настроек', () => {
  const rules = formatRulesDoc({ indent: 2, alignAs: true, extraBlocks: ['TRACEMSG'] });
  const text = rules.join(' ');
  assert.ok(text.includes('2 пробела'));
  assert.ok(text.includes('выравниваются колонкой'));
  assert.ok(text.includes('TRACEMSG'));
  const off = formatRulesDoc({}).join(' ');
  assert.ok(off.includes('4 пробела') && off.includes('не выравниваются'));
});

test('formatScript: однострочный LOAD с полями — одно поле на строку, ведущие запятые', () => {
  const out = formatScript('Продажи:\nLOAD Код, Сумма, Дата FROM qvd;').split('\n');
  assert.deepEqual(out, ['Продажи:', 'LOAD', ' Код', ',Сумма', ',Дата', 'FROM qvd;']);
  // «LOAD * FROM x;» без полей не трогается.
  assert.equal(formatScript('LOAD * FROM x;'), 'LOAD * FROM x;');
});

test('formatScript: строчный комментарий не глотает остаток скрипта', () => {
  // Регрессия: «//» маскировался до конца ВСЕГО текста — после первого
  // комментария форматтер не видел ни одного оператора и сообщал
  // «нечего менять» (живой случай: скрипт Jira worklog с // перед LOAD).
  const src = [
    '// 1. Забираем сырые данные',
    'Raw:',
    'LOAD',
    '    issue_key,',
    '    parent_key;',
    '// 2. Сортируем',
    'Sorted:',
    'NoConcatenate',
    'LOAD *',
    'RESIDENT Raw',
    'ORDER BY issue_key DESC;',
  ].join('\n');
  const out = formatScript(src);
  assert.notEqual(out, src, 'скрипт с комментариями должен форматироваться');
  assert.ok(out.includes(' issue_key\n,parent_key;'), 'поля LOAD перестроены (первое — без запятой)');
  assert.ok(out.includes('// 1. Забираем сырые данные'), 'комментарий сохранён');
  assert.ok(out.includes('///$tab') === false, 'лишнего нет');
  // ///$tab остаётся в колонке 0. Оператор с комментарием «//» внутри не
  // перестраивается: раньше поле после комментария склеивалось с ним в одну
  // строку и исчезало — и эта порча была закреплена здесь как «норма».
  const withTab = formatScriptDetailed("///$tab 01_ Данные\nRaw:\nLOAD a, // хвостовой комментарий\n b\nRESIDENT S;", {});
  assert.equal(withTab.script.split('\n')[0], '///$tab 01_ Данные', '///$tab в колонке 0');
  assert.ok(withTab.script.includes('// хвостовой комментарий'), 'комментарий сохранён');
  assert.equal(meaningOf(withTab.script), meaningOf("///$tab 01_ Данные\nRaw:\nLOAD a, // хвостовой комментарий\n b\nRESIDENT S;"), 'смысл сохранён');
  assert.ok(withTab.script.includes('\nb\nRESIDENT S;'), 'поле b осталось кодом, а не текстом комментария');
  assert.ok(withTab.warnings.some((w) => w.includes('внутри оператора есть комментарий')), 'предупреждение называет причину');
});

test('formatScript: незакрытая кавычка не слепит остаток файла (предохранитель)', () => {
  // Регрессия: строка с нечётным апострофом (опечатка) маскировалась до
  // конца файла — всё после неё не форматировалось, кнопка «Формат»
  // сообщала «менять нечего». Лимит фрагмента (MAX_PROTECT_LINES) оставляет
  // сломанный фрагмент как текст, разбор продолжается.
  const filler = Array.from({ length: MAX_PROTECT_LINES + 20 }, (_, i) => `// строка ${i}`).join('\n');
  const src = [
    'T1:',
    'LOAD a, b',
    'RESIDENT S;',
    "сломано 'здесь",           // незакрытая кавычка — дальше раньше не разбиралось
    filler,                     // хвост длиннее лимита: раньше уходил в фрагмент до конца файла
    'T2:',
    'LOAD c, d',
    'RESIDENT R;',
  ].join('\n');
  const r = formatScriptDetailed(src, {});
  assert.ok(r.warnings.some((w) => w.includes('не найден закрывающий')), 'предупреждение о незакрытой кавычке');
  assert.ok(r.script.includes('LOAD\n c\n,d\nRESIDENT R;'), 'LOAD после сломанного фрагмента отформатирован');
});

test('splitScriptSections: шапка, вкладки, границы строк', () => {
  const src = [
    'SET ThousandSep=\' \';',
    '///$tab 02_ Иерархия',
    'Raw:',
    'LOAD a FROM x;',
    '///$tab 03_ Данные',
    'T:',
    'LOAD b FROM y;',
  ].join('\n');
  const secs = splitScriptSections(src);
  assert.deepEqual(secs.map((s) => s.name), ['(без вкладки)', '02_ Иерархия', '03_ Данные']);
  assert.deepEqual([secs[1].from, secs[1].to], [2, 4], 'to — строка до следующего маркера (включительно)');
  assert.ok(secs[1].text.startsWith('///$tab 02_ Иерархия'), 'чанк начинается с маркера');
  // Скрипт, начинающийся с вкладки, — без шапки; без вкладок — одна секция.
  assert.deepEqual(splitScriptSections('///$tab A\nT:\nLOAD a;').map((s) => s.name), ['A']);
  const whole = splitScriptSections('T:\nLOAD a FROM x;');
  assert.deepEqual(whole.map((s) => s.name), ['(без вкладки)']);
  assert.equal(whole[0].text, 'T:\nLOAD a FROM x;');
});

test('formatScriptSections: выбранная секция форматируется, остальные байт в байт', () => {
  const raw = (fields) => [`T_${fields}:`, 'LOAD a, b', `RESIDENT S_${fields};`].join('\n');
  const src = [
    '///$tab 01_ Первый',
    raw('A'),
    '///$tab 02_ Второй',
    raw('B'),
  ].join('\n');
  const formatted = formatScriptDetailed(src, {}).script;
  const r = formatScriptSections(src, {}, new Set(['01_ Первый']));
  // Первая секция отформатирована, вторая — байт в байт.
  assert.equal(r.script.split('///$tab 02_ Второй')[0], formatted.split('///$tab 02_ Второй')[0]);
  assert.ok(r.script.includes('///$tab 02_ Второй\nT_B:\nLOAD a, b\nRESIDENT S_B;'), 'вторая секция не тронута');
  assert.ok(formatted.includes(',b\nRESIDENT S_B;'), 'полный формат перестраивает вторую');
  // included = null — форматируется всё (эквивалент formatScriptDetailed).
  assert.equal(formatScriptSections(src, {}, null).script, formatted);
  // Предупреждения секций — с префиксом (многострочный LOAD без FROM/RESIDENT).
  const withWarn = formatScriptSections('///$tab 01_X\nT:\nLOAD a,\nb;\n///$tab 02_Y\nU:\nLOAD c\nRESIDENT R;\n', {}, new Set(['01_X']));
  assert.ok(withWarn.warnings.some((w) => w.startsWith('[01_X] ')), 'префикс секции');
  assert.ok(!withWarn.warnings.some((w) => w.startsWith('[02_Y] ')), 'неформатированная секция без предупреждений');
});

test('formatScript: зона fmt:off защищает LOAD от перестроения полей', () => {
  // Раньше fmt:off действовал только на отступы: LOAD внутри зоны всё равно
  // разбирали на «одно поле на строку». Теперь зона сильнее правил.
  const src = [
    'T:',
    'LOAD a, b',
    'RESIDENT S;',
    '// fmt:off',
    'U:',
    'LOAD c,   d',
    'RESIDENT R;',
    '// fmt:on',
    'V:',
    'LOAD e, f',
    'RESIDENT Q;',
  ].join('\n');
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes('U:\nLOAD c,   d\nRESIDENT R;'), 'LOAD в зоне не перестроен — байт в байт');
  assert.ok(r.script.includes('LOAD\n e\n,f\nRESIDENT Q;'), 'LOAD после зоны отформатирован');
  assert.ok(r.script.includes('LOAD\n a\n,b\nRESIDENT S;'), 'LOAD до зоны отформатирован');
});

test('formatScript: запятые внутри функций не режут поле (все функции, не только ApplyMap)', () => {
  // Живой случай: ApplyMap/SubField разрезались по запятым аргументов на
  // «псевдополя». Список полей режется только по запятым верхнего уровня
  // (вне скобок) — верно для ЛЮБОЙ функции с аргументами.
  const src = [
    'Dim:',
    'LOAD',
    '    ID',
    ",ApplyMap('CustomerMap'",
    '    ,SubField(PathName',
    "    ,'\\'",
    '    ,2)',
    '    ,Null()) as PathCustomer2',
    'FROM [lib://Data/dim.qvd];',
  ].join('\n');
  const r = formatScriptDetailed(src, {});
  assert.ok(
    r.script.includes(",ApplyMap('CustomerMap',SubField(PathName,'\\',2),Null()) as PathCustomer2"),
    'вызов функции — одно поле, запятые аргументов внутри',
  );
  assert.ok(!r.script.includes(';;'), 'нет задвоенного «;» от «//» внутри [lib://…]');
  // Хвостовые запятые — то же поле одной строкой.
  const r2 = formatScriptDetailed(src, { commaStyle: 'trailing' });
  assert.ok(
    r2.script.includes("ApplyMap('CustomerMap',SubField(PathName,'\\',2),Null()) as PathCustomer2"),
    'trailing: то же поведение',
  );
  // Другие функции с запятыми в аргументах — тоже одно поле.
  const fn = formatScriptDetailed([
    'M:',
    'LOAD',
    '    Sum(Amount) as S,',
    '    If(Flag = 1, A, B) as F,',
    '    Left(Name, 3) as L,',
    '    [Поле, с запятой] as N',
    'RESIDENT T;',
  ].join('\n'), {});
  assert.ok(fn.script.includes(',If(Flag = 1, A, B) as F'), 'If — одним полем');
  assert.ok(fn.script.includes(',Left(Name, 3) as L'), 'Left — одним полем');
  assert.ok(fn.script.includes(',[Поле, с запятой] as N'), 'запятая внутри [скобок] не режет имя поля');
  assert.ok(fn.script.includes(' Sum(Amount) as S'), 'Sum — первым полем');
  // FROM с lib:// — хвост цел: один «;», подключение не «съедено».
  const lib = formatScriptDetailed('T:\nLOAD a\nFROM [lib://Data/x.qvd];', {});
  assert.ok(lib.script.trimEnd().endsWith('FROM [lib://Data/x.qvd];'), 'lib:// в FROM — без артефактов');
});

/* ── Этап 6, шаг 1.1: форматтер не меняет смысл скрипта ─────────────────
 * Регрессии найдены на реальном скрипте пользователя (1088 строк, 0.27.2–0.37.0):
 * терялись поля после комментария, фильтр WHERE, «;», рвались имена в [скобках].
 */

const fixture = new URL('./fixtures/format-risky.qvs', import.meta.url);

test('formatScript: имена в [скобках] не рвутся — запятая, апостроф, два пробела, «from» в имени', () => {
  const r = formatScriptDetailed("Names:\nLOAD [Date from], [Date to], Amount,\n  [It's  a name]\nFROM x;", {});
  // Раньше «[Date from]» рвался на «[Date from, [Date to]…» и поля терялись.
  assert.equal(r.script, "Names:\nLOAD\n [Date from]\n,[Date to]\n,Amount\n,[It's  a name]\nFROM x;");
  assert.deepEqual(r.warnings, []);
  assertSameMeaning("Names:\nLOAD [Date from], [Date to], Amount,\n  [It's  a name]\nFROM x;", 'скобки-имена');
});

test('formatScript: INLINE-таблица не сворачивается в одну строку', () => {
  const src = 'Cal:\nLOAD * INLINE [\na, b\n1, 2\n3, 4\n];';
  assert.equal(formatScriptDetailed(src, {}).script, src);
  assertSameMeaning(src, 'INLINE');
});

test('formatScript: LOAD * в несколько строк не разделяется на «поля»', () => {
  const r = assertSameMeaning('X:\nLOAD *\nRESIDENT Y;', 'LOAD *');
  assert.ok(r.script.includes(' *'), 'звёздочка на месте');
  assert.ok(r.script.includes('RESIDENT Y;'));
});

test('formatScript: комментарий на своей строке внутри LOAD — перестройка с сохранением комментария', () => {
  const src = 'T1:\nLOAD\n  a,\n  // комментарий между полями\n  b\nFROM x;\nT2:\nLOAD a, b\nFROM y;';
  const r = formatScriptDetailed(src, {});
  // Раньше (0.27.2–0.37.0) «b» склеивался с комментарием и исчезал из кода;
  // в 1.1 такой оператор оставляли как есть; с 2.7 он перестраивается,
  // а комментарий остаётся на своей строке между полями.
  assert.ok(r.script.includes(' a\n// комментарий между полями\n,b\nFROM x;'), r.script);
  assert.equal(r.warnings.length, 0, JSON.stringify(r.warnings));
  assert.ok(r.script.includes('T2:\nLOAD\n a\n,b\nFROM y;'), 'следующий оператор отформатирован');
  assertSameMeaning(src, 'комментарий внутри LOAD');
});

test('formatScript: комментарий на строке с кодом — оператор оставлен как есть, с предупреждением', () => {
  // Склейка строк поместила бы хвостовой комментарий в середину поля —
  // такие операторы не перестраиваются, предупреждение называет причину.
  const src = 'T1:\nLOAD a, // хвостовой комментарий\n  b\nFROM x;\nT2:\nLOAD c, d\nFROM y;';
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes('LOAD a, // хвостовой комментарий'), 'исходные строки сохранены');
  assert.equal(r.warnings.length, 1, JSON.stringify(r.warnings));
  assert.ok(r.warnings[0].startsWith('Строки 2–4:'), `номера строк исходника: ${r.warnings[0]}`);
  assert.ok(r.warnings[0].includes('комментарий «//» на строке с кодом'), r.warnings[0]);
  assert.ok(r.script.includes('T2:\nLOAD\n c\n,d\nFROM y;'), 'следующий оператор отформатирован');
  assertSameMeaning(src, 'комментарий на строке с кодом');
});

test('formatScript: закомментированные поля над живым полем не глотают его', () => {
  const src = 'T4:\nLOAD\n  a,\n//  закомментированное поле,\n//  ещё одно,\n  d\nFROM x;';
  const r = formatScriptDetailed(src, {});
  assert.ok(/,d\nFROM x;/.test(r.script), 'живое поле d осталось');
  assert.ok(r.script.includes('//  закомментированное поле,'), 'закомментированное не воскрешено');
  assert.ok(r.script.includes('//  ещё одно,'), 'второй комментарий сохранён');
  assertSameMeaning(src, 'закомментированные поля');
});

test('formatScript: фильтр WHERE с комментариями не теряется', () => {
  const src = "W:\nLOAD a, b\nFROM t\nWhere\n//   Num(Floor(\"x\"))  >=45658 and\n SubField(issue_key,'-',1) >0\n//and time_spent_hours>0\n ;";
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes("SubField(issue_key,'-',1) >0"), 'условие на месте');
  assert.ok(r.script.trimEnd().endsWith(';'), 'точка с запятой на месте');
  assertSameMeaning(src, 'WHERE с комментариями');
});

test('formatScript: комментарий после «;» относится к законченномому оператору', () => {
  const src = 'A:\nLOAD a, b FROM t; // таблица A\nB:\nLOAD c, d FROM u;\nSTORE B INTO [u.qvd];';
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes('FROM t; // таблица A'), 'комментарий при своём операторе');
  assert.ok(r.script.includes('STORE B INTO [u.qvd];'));
  assert.deepEqual(r.warnings, []);
  assertSameMeaning(src, 'комментарий после точки с запятой');
});

test('formatScript: LOAD перед SQL SELECT не «проглатывает» SQL и не теряет «;»', () => {
  const src = 'Raw:\nLOAD\n  id,\n  amt;\nSQL SELECT `id`, `amt`\nFROM db.tbl;';
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes('\n id\n,amt;\nSQL SELECT `id`, `amt`\nFROM db.tbl;'), r.script);
  assertSameMeaning(src, 'LOAD + SQL SELECT');
});

test('formatScript: LOAD длиннее 200 строк не обрывается', () => {
  const fields = Array.from({ length: 250 }, (_, i) => (i < 249 ? `f${i + 1},` : `f${i + 1}`));
  const src = `Big:\nLOAD\n${fields.join('\n')}\nFROM x;\nSTORE Big INTO [big.qvd];`;
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes('\n f1\n,f2\n,f3\n'), 'перестроен с начала');
  assert.ok(r.script.includes('\n,f250\nFROM x;\nSTORE Big INTO [big.qvd];'), 'и до конца, STORE на месте');
  assert.equal(r.warnings.length, 0, JSON.stringify(r.warnings));
  assertSameMeaning(src, '250 полей');
});

test('formatScript: незакрытая скобка «[» не маскирует остаток файла', () => {
  const broken = "T:\nLOAD a, [it is broken, b\nFROM x;\nU:\nLOAD c, d\nRESIDENT R;";
  const r = formatScriptDetailed(broken, {});
  // Скобка не закрыта — как имя не маскируется, запятая внутри неё режет как обычно.
  assert.ok(r.script.includes(",[it is broken, b\nFROM x;"), r.script);
  assert.ok(r.script.includes('U:\nLOAD\n c\n,d\nRESIDENT R;'), 'следующий оператор отформатирован');
  // Смысл здесь не сверяем: на незакрытой скобке оракул сам считает «всё до
  // конца файла — имя в скобках» и видит пробел после LOAD как изменение.
  // Незакрытая скобка с апострофом внутри = незакрытая строка: в длинном файле
  // срабатывает предохранитель, остаток форматирования не теряется.
  const filler = Array.from({ length: MAX_PROTECT_LINES + 20 }, (_, i) => `// строка ${i}`).join('\n');
  const long = `T:\nLOAD a, [it's broken, b\nFROM x;\n${filler}\nU:\nLOAD c, d\nRESIDENT R;`;
  const lr = formatScriptDetailed(long, {});
  assert.ok(lr.warnings.some((w) => w.includes('не найден закрывающий')), JSON.stringify(lr.warnings));
  assert.ok(lr.script.includes('U:\nLOAD\n c\n,d\nRESIDENT R;'), 'оператор после сломанной строки отформатирован');
  assert.ok(lr.script.trimEnd().endsWith('RESIDENT R;'), 'конец файла на месте');
});

test('formatScript: alignAs работает и с именем в [скобках]', () => {
  const r = formatScriptDetailed('LOAD\n    A as [Дата],\n    LongName as [Месяц]\nFROM x;', { alignAs: true });
  const lines = r.script.split('\n');
  assert.equal(lines[1].indexOf(' as '), lines[2].indexOf(' as '), r.script);
  assertSameMeaning('LOAD\n    A as [Дата],\n    LongName as [Месяц]\nFROM x;', 'alignAs + скобки');
});

test('formatScript: фикстура рискованных шаблонов — смысл сохранён целиком и по секциям', () => {
  const src = readFileSync(fixture, 'utf8');
  const r = formatScriptDetailed(src, {});
  assert.equal(meaningOf(r.script), meaningOf(src), 'полный формат изменил смысл фикстуры');
  assert.ok(r.warnings.length > 0, 'рискованные места названы предупреждениями');
  const secs = splitScriptSections(src);
  assert.equal(secs.length, 4);
  for (const s of secs) {
    const out = formatScriptSections(src, {}, new Set([s.name])).script;
    assert.equal(meaningOf(out), meaningOf(src), `формат секции «${s.name}» изменил смысл`);
  }
  assert.equal(formatScriptSections(src, {}, new Set(secs.map((s) => s.name))).script, r.script, 'все секции = полный формат');
});

test('formatScript: trailing-запятая перед «;» — оператор не перестроен, но смысл верен', () => {
  const src = 'Trailing:\nLOAD a,\n  b,\n;';
  const r = formatScriptDetailed(src, {});
  assert.ok(r.script.includes('a,\nb,\n;'), r.script);
  assertSameMeaning(src, 'висячая запятая');
});
