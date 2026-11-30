/**
 * Форматтер загрузочных скриптов Qlik Sense (QVS) — по спецификации
 * «Правила форматирования загрузочных скриптов Qlik Sense (QVS)».
 *
 * Главный принцип: не сломать рабочий скрипт важнее идеальной красоты.
 * Если разбор строки сомнителен — строка остаётся как есть, в предупреждения
 * пишется причина.
 *
 * Пайплайн:
 *  1. Маскирование защищённых фрагментов (строки, комментарии, имена в
 *     [скобках], ///$tab, $(…), {<…>}) плейсхолдерами — п. 3.
 *  2. Структурный проход: отступы по стеку блоков {type, line, depth}
 *     (п. 1–2), проверки типов END, незакрытых блоков, глубины.
 *  3. Проход операторов LOAD/SELECT: одно поле на строку, ведущие
 *     запятые, ключевые слова на уровне LOAD (п. 4–5) — с предохранителем:
 *     оператор перестраивается, только если код без комментариев и все
 *     комментарии после перестройки те же; иначе он остаётся как есть.
 *  4. alignAs — выравнивание алиасов колонкой (п. 4.4, опция).
 *  5. Восстановление маскированных фрагментов.
 *
 * Зоны // fmt:off … // fmt:on копируются без изменений (п. 3.2).
 */

/** Максимальная глубина по умолчанию (п. 2.5). */
export const DEFAULT_MAX_DEPTH = 8;

/**
 * Предохранитель маскирования: фрагмент, который не закрылся и глотает
 * больше этого числа строк, не считается защищённым — это опечатка вроде
 * лишнего апострофа или незакрытого /*, и без лимита она делает форматтер
 * слепым до конца файла («Форматирование не изменило текст»).
 */
export const MAX_PROTECT_LINES = 200;

/** Число переводов строки между позициями (для лимита фрагмента). */
function linesBetween(text, from, to) {
  let count = 0;
  for (let k = from; k < to && k < text.length; k += 1) {
    if (text[k] === '\n') count += 1;
  }
  return count;
}

/** Номер строки (1-) позиции — для предупреждений. */
function lineOf(text, pos) {
  let line = 1;
  for (let k = 0; k < pos && k < text.length; k += 1) {
    if (text[k] === '\n') line += 1;
  }
  return line;
}


const BLOCK_END = /^end\s+(sub|if|switch)\b|^next\b|^loop\b/i;
const BLOCK_MID = /^(else|elseif)\b/i;
const BLOCK_CASE = /^(case|default)\b/i;
/** WHEN — модификатор EXIT …, меткой блока не является (п. 1.6). */
const WHEN_RE = /^when\b/i;
/** Многострочный оператор IF: начинается с IF и содержит THEN (п. 1.8). */
const IF_OPERATOR = /^if\b.*\bthen\b/i;
/** Ключевые слова LOAD/SELECT на уровне оператора (п. 4.3). */
const LOAD_KEYWORD = /^(from|resident|where|group by|order by|join|inner join|left join|right join)\b/i;
const LOAD_KEYWORD_SPLIT = /\s+(?=(?:from|resident|where|group by|order by|join|inner join|left join|right join)\b)/i;

/** Строка отступа по числу пробелов (1–8). */
export function indentUnitFor(indent) {
  const n = Math.min(8, Math.max(1, Number(indent) || 4));
  return ' '.repeat(n);
}

/** Регэксп открывающих строк с учётом пользовательских конструкций. */
function blockStartRegex(extraBlocks) {
  const extra = (extraBlocks ?? [])
    .map((k) => String(k ?? '').trim())
    .filter(Boolean)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const head = extra.length ? `${extra.join('|')}|` : '';
  return new RegExp(`^(${head}sub|for|do|switch)\\b|^(if)\\b.*\\bthen\\s*$`, 'i');
}

/**
 * Маскирование защищённых фрагментов (п. 3.1): строки '…'/"…",
 * комментарии // и /* *\/, REM … ;, $(…), $(=…), set analysis {<…>}.
 * Возвращает { text, fragments } — плейсхолдеры \u0001N\u0001.
 * @param {string} text
 * @param {string[]} [warnings] — сюда пишутся случаи сработавшего предохранителя
 */
function maskProtected(text, warnings = []) {
  const fragments = [];
  let out = '';
  let i = 0;
  const push = (frag) => { fragments.push(frag); return `\u0001${fragments.length - 1}\u0001`; };
  const n = text.length;
  // Фрагмент, который не закрылся и уходит до конца файла: если он глотает
  // больше лимита строк — это почти наверняка опечатка (лишний апостроф,
  // незакрытый комментарий), а не строка. Оставляем символ как текст и
  // продолжаем разбор — иначе форматтер слеп на весь остаток файла.
  const swallowGuard = (start, closer) => {
    if (linesBetween(text, start, n) <= MAX_PROTECT_LINES) return false;
    warnings.push(`Строка ${lineOf(text, start)}: не найден закрывающий «${closer}» — текст после этой позиции не считался защищённым (проверьте кавычку/комментарий)`);
    return true;
  };
  while (i < n) {
    const rest2 = text.slice(i, i + 2);
    if (rest2 === '//') {
      // Строчный комментарий — только до конца строки: до фикса «//» глотал
      // весь остаток файла, и после первого комментария форматтер не видел
      // ни одного оператора (кнопка «Формат» честно сообщала «менять нечего»).
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      out += push(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (rest2 === '/*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      if (stop === n && swallowGuard(i, '*/')) { out += '/'; i += 1; continue; }
      out += push(text.slice(i, stop));
      i = stop;
      continue;
    }
    const c = text[i];
    if (c === '[') {
      // Имя в [скобках] — единый фрагмент, как строка: «//» внутри него
      // (lib://…), апостроф и запятые — часть имени, а не синтаксис.
      // Заодно ключевые слова и запятые внутри имени не разбираются.
      // Незакрытая скобка не маскируется — у неё нет конца.
      const end = text.indexOf(']', i + 1);
      if (end !== -1) {
        out += push(text.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) {
        if (text[j] === c && text[j + 1] === c) { j += 2; continue; }
        if (text[j] === c) { j += 1; break; }
        j += 1;
      }
      if (j >= n && swallowGuard(i, c)) { out += c; i += 1; continue; }
      out += push(text.slice(i, j));
      i = j;
      continue;
    }
    if (/^rem\b/i.test(text.slice(i, i + 4))) {
      const end = text.indexOf(';', i);
      const stop = end === -1 ? n : end + 1;
      if (stop === n && swallowGuard(i, ';')) { out += text.slice(i, i + 3); i += 3; continue; }
      out += push(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (rest2 === '$(') {
      let depth = 0;
      let j = i + 1;
      for (; j < n; j += 1) {
        if (text[j] === '(') depth += 1;
        else if (text[j] === ')') { depth -= 1; if (depth === 0) { j += 1; break; } }
      }
      if (j >= n && swallowGuard(i, ')')) { out += '$'; i += 1; continue; }
      out += push(text.slice(i, j));
      i = j;
      continue;
    }
    if (text.slice(i, i + 2) === '{<') {
      const end = text.indexOf('}>', i);
      const stop = end === -1 ? n : end + 2;
      if (stop === n && swallowGuard(i, '}>')) { out += '{'; i += 1; continue; }
      out += push(text.slice(i, stop));
      i = stop;
      continue;
    }
    out += c;
    i += 1;
  }
  return { text: out, fragments };
}

/** Возвращает маскированные фрагменты на место. */
function unmask(text, fragments) {
  return String(text ?? '').replace(/\u0001(\d+)\u0001/g, (_, idx) => fragments[Number(idx)] ?? '');
}

/**
 * Человекочитаемый перечень правил — панель «Как форматируется».
 * Строится из текущих настроек, чтобы не расходиться с кодом.
 *
 * @param {object} [opts] — настройки форматирования
 * @returns {string[]} строки-правила
 */
export function formatRulesDoc(opts = {}) {
  const indent = Math.min(8, Math.max(1, Number(opts.indent) || 4));
  const maxDepth = Math.max(2, Number(opts.maxDepth) || DEFAULT_MAX_DEPTH);
  const extra = (opts.extraBlocks ?? []).filter(Boolean);
  const comma = opts.commaStyle === 'trailing' ? 'в конце строки, после поля' : 'в начале строки, перед полем';
  return [
    `Отступ — ${indent} пробела(ов) на уровень; табы заменяются пробелами.`,
    'Открывают блок: SUB, FOR, DO, SWITCH, многострочный IF … THEN.',
    'Закрывают: END SUB / END IF / END SWITCH, NEXT, LOOP.',
    'ELSE/ELSEIF — на уровне открывающей; CASE и DEFAULT внутри SWITCH — +1.',
    'WHEN — модификатор EXIT …, отступ не даёт.',
    'Однострочные конструкции — по итоговому балансу строки; If(…) как функция блок не открывает.',
    `Глубина больше ${maxDepth} — предупреждение; END не того типа и незакрытые блоки — предупреждения.`,
    'Строки, комментарии, ///$tab, $(…), {<…>} не трогаются; зоны // fmt:off / fmt:on — без изменений.',
    extra.length ? `Дополнительные блоки пользователя: ${extra.join(', ')}.` : null,
    'Многострочные LOAD/SELECT: одно поле на строку, продолжение +1, FROM/RESIDENT/WHERE/GROUP BY/ORDER BY — на уровне LOAD.',
    // Предохранитель этапа 6: правило должно быть видно в панели.
    'Комментарий «//» на своей строке внутри LOAD/SELECT сохраняется на своей строке; оператор остаётся как есть (с предупреждением), если комментарий стоит на строке с кодом или не подтверждено, что перестройка строк сохраняет смысл.',
    `Запятые в списке полей: ${comma} (commaStyle), вплотную к полю.`,
    opts.alignAs ? 'Алиасы «as [поле]» выравниваются колонкой.' : 'Алиасы «as [поле]» не выравниваются (alignAs выключен).',
    'Не уверен в разборе строки — строка остаётся как есть, добавляется предупреждение.',
  ];
}

/**
 * Форматирование с предупреждениями.
 * @param {string} src
 * @param {object} [opts] — indent, cleanSpaces, alignAs, extraBlocks,
 *   commaStyle ('leading'|'trailing'), maxDepth, oneFieldPerLine
 * @returns {{ script: string, warnings: string[] }}
 */
export function formatScriptDetailed(src, opts = {}) {
  const warnings = [];
  const indentUnit = indentUnitFor(opts.indent);
  const maxDepth = Math.max(2, Number(opts.maxDepth) || DEFAULT_MAX_DEPTH);
  const cleanSpaces = opts.cleanSpaces !== false;
  const startRe = blockStartRegex(opts.extraBlocks);

  const masked = maskProtected(String(src ?? '').replace(/\r\n?/g, '\n'), warnings);
  const rawLines = masked.text.split('\n');
  const fragments = masked.fragments;

  const strip = (line) => (cleanSpaces
    ? line.replace(/[ \t]+/g, ' ').replace(/^[ \t]+|[ \t]+$/g, '').replace(/[ \t]+,/g, ',')
    : line.replace(/[ \t]+$/g, ''));

  const stack = []; // { type, line, depth } — п. 2.1
  let depth = 0;
  let fmtOff = false;
  // Индексы строк в out, скопированных из зоны fmt:off: reformatLoadStatements
  // не имеет собственного представления о зоне — передаём эти индексы, чтобы
  // оператор внутри зоны оставался как есть (индексы совпадают с out: каждая
  // исходная строка даёт один push, кроме схлопнутых пустых).
  const protectedOut = new Set();
  const out = [];
  // Настоящий номер строки исходника для каждой строки masked-текста:
  // плейсхолдер может содержать переводы строк (блок-комментарий, INLINE),
  // и простой индекс после него отстаёт от реального номера.
  const lineNos = [];
  let srcLine = 1;
  for (const rawLine of rawLines) {
    lineNos.push(srcLine);
    srcLine += (unmask(rawLine, fragments).match(/\n/g) ?? []).length + 1;
  }
  // emit пишет строку и запоминает её номер в исходнике — по нему
  // reformatLoadStatements сообщает, какой оператор оставлен без изменений.
  const outNo = [];
  let lineNo = 0;
  const emit = (text) => { out.push(text); outNo.push(lineNo); };

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const raw = rawLines[idx];
    lineNo = lineNos[idx];
    const plain = unmask(raw, fragments);
    // ///$tab — всегда в колонке 0 (п. 3.1).
    if (/^\s*\/\/\/\$tab/i.test(plain)) { emit(plain.replace(/^\s+/, '')); continue; }

    // fmt:off / fmt:on (п. 3.2).
    if (/\/\/\s*fmt:off/i.test(plain)) { protectedOut.add(out.length); emit(raw.trimEnd()); fmtOff = true; continue; }
    if (/\/\/\s*fmt:on/i.test(plain)) { protectedOut.add(out.length); emit(raw.trimEnd()); fmtOff = false; continue; }
    if (fmtOff) { protectedOut.add(out.length); emit(raw.trimEnd()); continue; }

    const line = strip(raw);
    const trimmed = line.trim();
    if (!trimmed) { if (out.length && out[out.length - 1] !== '') emit(''); continue; }
    const maskedLower = trimmed.toLowerCase();
    const lower = unmask(trimmed, fragments).toLowerCase();

    // WHEN — модификатор, отступ не даёт (п. 1.6).
    if (WHEN_RE.test(lower)) { emit(indentUnit.repeat(depth) + trimmed); continue; }

    if (BLOCK_END.test(lower)) {
      // П. 2.3: END не того типа — предупреждение, блок закрывается.
      const top = stack[stack.length - 1];
      const kind = /\bend\s+sub\b/i.test(lower) ? 'sub'
        : /\bend\s+if\b/i.test(lower) ? 'if'
        : /\bend\s+switch\b/i.test(lower) ? 'switch'
        : /\bnext\b/i.test(lower) ? 'for' : 'do';
      if (top && top.type !== kind && top.type !== 'user') {
        warnings.push(`Строка ${lineNo}: «${trimmed}» — ожидался END ${top.type.toUpperCase()} (открыт на строке ${top.line})`);
      }
      const closed = top ? stack.pop() : null;
      depth = closed ? closed.depth : Math.max(0, depth - 1);
      emit(indentUnit.repeat(depth) + trimmed);
      continue;
    }

    if (BLOCK_CASE.test(lower)) {
      // CASE/DEFAULT внутри SWITCH — +1 (п. 1.5), тело CASE — ещё +1.
      const top = stack[stack.length - 1];
      const base = top && top.type === 'switch' ? top.depth : Math.max(0, depth - 1);
      out.push(indentUnit.repeat(base + 1) + trimmed);
      depth = top && top.type === 'switch' ? base + 2 : base + 1;
      continue;
    }

    if (BLOCK_MID.test(lower)) {
      // ELSE/ELSEIF — на уровне открывающего IF (п. 1.4).
      const base = stack.length ? stack[stack.length - 1].depth : Math.max(0, depth - 1);
      emit(indentUnit.repeat(base) + trimmed);
      continue;
    }

    emit(indentUnit.repeat(depth) + trimmed);

    // Открывающие: IF — только оператор с THEN (п. 1.8); If( — функция.
    if (startRe.test(maskedLower) || (/^if\b/i.test(lower) && IF_OPERATOR.test(lower))) {
      const type = /^switch\b/i.test(lower) ? 'switch'
        : /^sub\b/i.test(lower) ? 'sub'
        : /^for\b/i.test(lower) ? 'for'
        : /^do\b/i.test(lower) ? 'do' : 'if';
      stack.push({ type, line: lineNo, depth });
      depth += 1;
      if (depth > maxDepth) {
        warnings.push(`Строка ${lineNo}: глубина вложенности ${depth} больше ${maxDepth} (п. 2.5)`);
      }
    }
  }

  // П. 2.4: незакрытые блоки в конце файла.
  for (const b of stack) {
    warnings.push(`Строка ${b.line}: ${b.type.toUpperCase()} не закрыт`);
  }

  // П. 4–5: многострочные LOAD/SELECT.
  let lines = out;
  if (opts.oneFieldPerLine !== false) {
    lines = reformatLoadStatements(lines, {
      commaStyle: opts.commaStyle === 'trailing' ? 'trailing' : 'leading',
      warnings,
      protectedOut,
      outNo,
      fragments,
    });
  }

  if (opts.alignAs) alignAsLines(lines);

  return { script: unmask(lines.join('\n'), fragments), warnings };
}

/** Удобная обёртка: только текст (совместимость со старым вызовом). */
export function formatScript(src, opts = {}) {
  return formatScriptDetailed(src, opts).script;
}

/**
 * Разрезает список полей по запятым верхнего уровня: запятая внутри
 * скобок (аргументы ApplyMap/If/Sum… или имя поля [a,b]) поле не режет.
 * Строки, $(…), {<…>} уже замаскированы на этот момент.
 */
function splitTopLevelCommas(s) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  return parts;
}

/** Плейсхолдер маскированного фрагмента: \u0001N\u0001. */
const PLACEHOLDER_RE = /\u0001(\d+)\u0001/g;

/** Это комментарий: строчный или блочный. */
function isCommentFragment(fragments, idx) {
  const frag = fragments[idx] ?? '';
  return frag.startsWith('//') || frag.startsWith('/*');
}

/**
 * Код строк без комментариев: строчный — до конца строки, блочный — целиком.
 * Именно так текст видит Qlik, поэтому эквивалентность проверяется по коду:
 * поле, уехавшее в конец строки со строчным комментарием, из кода исчезает.
 */
function codeOnly(lines, fragments) {
  return lines.map((line) => {
    let out = '';
    let last = 0;
    for (const m of line.matchAll(PLACEHOLDER_RE)) {
      if (!isCommentFragment(fragments, Number(m[1]))) continue;
      out += line.slice(last, m.index);
      if ((fragments[Number(m[1])] ?? '').startsWith('//')) return out;
      last = m.index + m[0].length;
    }
    return out + line.slice(last);
  }).join('\n');
}

/**
 * Токены смысла: код, разбитый на слова, имена, числа и знаки. Различия
 * только в пробелах и переводах строк не видны; строки, [скобки] и $(…)
 * проходят как плейсхолдеры — единые токены.
 */
function meaningTokens(text) {
  const out = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '\u0001') {
      const m = /^\u0001\d+\u0001/.exec(text.slice(i, i + 16));
      if (m) { out.push(m[0]); i += m[0].length; continue; }
    }
    if (c === '[') {
      // Незамаскированная скобка (закрывающей нет) — до конца строки.
      const e = text.indexOf('\n', i);
      const stop = e === -1 ? n : e;
      out.push(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (/\s/.test(c)) { i += 1; continue; }
    const m = /^[A-Za-zА-Яа-яЁё_$#][\wА-Яа-яЁё$#]*|^\d+(?:\.\d+)?|^(?:<=|>=|<>|:=|\|\|)/.exec(text.slice(i));
    if (m) { out.push(m[0].toLowerCase()); i += m[0].length; continue; }
    out.push(c);
    i += 1;
  }
  return out;
}

/** Комментарии набора строк по порядку — сравнивается, чтобы ни один не потерялся. */
function commentIds(lines, fragments) {
  const ids = [];
  for (const line of lines) {
    for (const m of line.matchAll(PLACEHOLDER_RE)) {
      if (isCommentFragment(fragments, Number(m[1]))) ids.push(m[1]);
    }
  }
  return ids.join(',');
}

/**
 * Одинаковый ли смысл у двух наборов строк: тот же код без комментариев
 * и те же комментарии. Единственное допустимое различие — «;» в самом конце.
 */
function sameMeaning(a, b, fragments) {
  const ta = meaningTokens(codeOnly(a, fragments));
  const tb = meaningTokens(codeOnly(b, fragments));
  const extraSemi = tb.length === ta.length + 1 && tb[tb.length - 1] === ';';
  if (!extraSemi && tb.length !== ta.length) return false;
  const codes = extraSemi ? tb.slice(0, -1) : tb;
  return ta.join('\u0000') === codes.join('\u0000')
    && commentIds(a, fragments) === commentIds(b, fragments);
}

/**
 * Многострочные LOAD/SELECT: одно поле на строку, ведущие запятые,
 * ключевые слова — на уровне оператора, «;» в конце (п. 4–5).
 * Однострочные операторы не трогаются. Оператор с любой строкой из
 * protectedOut (зона fmt:off) копируется как есть — зона сильнее правил.
 *
 * Предохранитель (этап 6): перестройка строк склеивает строки оператора, и
 * «//»-комментарий закрывает всё до конца склеенной строки — поле после
 * комментария исчезало молча. Теперь оператор с комментарием «//» внутри
 * не перестраивается, а результат любой перестройки сверяется с исходником
 * по коду без комментариев; при расхождении оператор остаётся как был.
 *
 * @param {string[]} lines — строки после структурного прохода (маскированные)
 * @param {{ commaStyle: string, warnings: string[], protectedOut?: Set<number>,
 *   outNo: number[], fragments: string[] }} opts
 */
function reformatLoadStatements(lines, { commaStyle, warnings, protectedOut, outNo, fragments }) {
  const out = [];
  let i = 0;
  const startsStatement = (line) => /^(load|select)\b/i.test(line.trim());
  const isTabMarker = (line) => /^\s*\/\/\/\$tab/i.test(line);
  const code = (line) => codeOnly([line], fragments);
  const hasLineComment = (line) => [...line.matchAll(PLACEHOLDER_RE)]
    .some((m) => (fragments[Number(m[1])] ?? '').startsWith('//'));

  while (i < lines.length) {
    const line = lines[i];
    if (!startsStatement(line)) { out.push(line); i += 1; continue; }
    const base = line.length - line.trimStart().length;
    const indent = line.slice(0, base);
    let j = i;
    let isProtected = false;
    let closed = false;
    const body = [];
    while (j < lines.length) {
      // Маркер вкладки начинается с «///» — это комментарий, оператор им не заканчивается.
      if (j > i && isTabMarker(lines[j])) { j -= 1; break; }
      if (protectedOut?.has(j)) isProtected = true;
      body.push(lines[j].trim());
      // Конец оператора — «;» в коде строки: хвостовой комментарий после него не мешает.
      if (/;\s*$/.test(code(lines[j]))) { closed = true; break; }
      j += 1;
    }
    if (j >= lines.length) j = lines.length - 1;
    const orig = lines.slice(i, j + 1);
    const keep = (note) => {
      out.push(...orig);
      if (note) warnings.push(`Строки ${outNo[i]}–${outNo[j]}: ${note}`);
    };
    if (isProtected) { keep(null); i = j + 1; continue; }
    if (!closed) { keep('в операторе LOAD/SELECT нет «;» — он оставлен как есть'); i = j + 1; continue; }

    // Текст — только код строк: комментарий на своей строке не попадает
    // в поля (2.7). Последняя строка целиком: хвостовой комментарий после
    // «;» остаётся при своём операторе.
    const text = orig
      .map((line, idx) => (idx === orig.length - 1 ? line.trim() : code(line).trim()))
      .filter((part, idx) => part && (idx === orig.length - 1 || code(orig[idx]).trim()))
      .join(' ')
      // Склейка строк даёт артефакт « запятая» (перенос перед запятой):
      // это наш собственный пробел — убираем всегда.
      .replace(/[ \t]+,/g, ',');
    // Однострочный оператор разбираем, только если в нём есть поля
    // (хотя бы одна запятая): «LOAD * FROM x;» остаётся как есть.
    const single = body.length === 1 && !/^\s*(?:load|select)\b[^,]*,/i.test(text);
    if (single) { keep(null); i = j + 1; continue; }

    // Комментарий «//» внутри оператора (не после завершающего «;»).
    // Хвостовой комментарий на строке кода — не перестраиваем: склейка
    // строк поместит его в середину поля. Комментарий на своей строке —
    // перестраиваем с сохранением комментария на своей строке (2.7).
    if (orig.slice(0, -1).some((line) => hasLineComment(line) && code(line).trim())) {
      keep('LOAD/SELECT не переформатирован, чтобы не изменить смысл: внутри оператора есть комментарий «//» на строке с кодом');
      i = j + 1;
      continue;
    }
    // Комментарии на своих строках: запоминаем, перед каким полем стоял каждый.
    const innerComments = [];
    let codeAcc = '';
    for (const line of orig) {
      if (!code(line).trim() && hasLineComment(line)) {
        innerComments.push({ at: Number.POSITIVE_INFINITY, text: line.trim() });
        continue;
      }
      codeAcc += ` ${code(line).trim()}`;
      const part = codeAcc.replace(/^\s*(load|select)\b/i, '').replace(/[;,]+\s*$/, '').trim();
      // Столько полей уже завершилось запятой: комментарий встаёт перед следующим.
      const done = part.endsWith(',') ? splitTopLevelCommas(part.slice(0, -1)).length : Math.max(0, splitTopLevelCommas(part).length - 1);
      // После FROM/RESIDENT/WHERE поля закончились: комментарий — в конец оператора.
      const inTail = /\b(from|resident|where)\b/i.test(codeAcc);
      for (const c of innerComments) if (c.at === Number.POSITIVE_INFINITY) c.at = inTail ? Number.POSITIVE_INFINITY : done;
    }

    const kwMatch = LOAD_KEYWORD_SPLIT.exec(text);
    let head = text;
    let tailParts = [];
    if (kwMatch) {
      head = text.slice(0, kwMatch.index).trim();
      tailParts = text.slice(kwMatch.index).trim().split(LOAD_KEYWORD_SPLIT).filter(Boolean);
    }
    const fieldsPart = head.replace(/^(load|select)\b/i, '').trim().replace(/[;,]+$/, '');
    const fields = fieldsPart ? splitTopLevelCommas(fieldsPart) : [];
    const commentsAt = new Map();
    for (const c of innerComments) {
      if (!commentsAt.has(c.at)) commentsAt.set(c.at, []);
      commentsAt.get(c.at).push(c.text);
    }
    const emitComments = (k) => {
      for (const text of commentsAt.get(k) ?? []) fresh.push(text);
      commentsAt.delete(k);
    };
    const fresh = [];
    fresh.push(`${indent}LOAD`);
    fields.forEach((f, k) => {
      emitComments(k);
      const field = f.trim();
      if (!field) return;
      const first = k === 0;
      if (commaStyle === 'leading') {
        fresh.push(`${first ? `${indent} ` : `${indent},`}${field}`);
      } else {
        fresh.push(`${indent} ${field}${k < fields.length - 1 ? ',' : ''}`);
      }
    });
    // Комментарии после последнего поля (перед FROM/RESIDENT и хвостом).
    if (commentsAt.size) for (const texts of commentsAt.values()) fresh.push(...texts);
    for (const part of tailParts) fresh.push(`${indent}${part.trim()}`);
    const lastIdx = fresh.length - 1;
    if (!/;\s*$/.test(code(fresh[lastIdx]))) fresh[lastIdx] = `${fresh[lastIdx]};`;

    // Предохранитель: перестройка обязана сохранить код и комментарии.
    if (!sameMeaning(orig, fresh, fragments)) {
      keep('LOAD/SELECT не переформатирован: не подтверждено, что перестройка строк не меняет смысл оператора');
      i = j + 1;
      continue;
    }
    out.push(...fresh);
    if (!tailParts.length) {
      // Предзагрузка перед SQL SELECT: источник — сам SELECT, это норма.
      const nextMeaningful = lines.slice(j + 1).find((line) => line.trim()) ?? '';
      if (!/^sql\b/i.test(nextMeaningful.trim())) {
        warnings.push(`Строки ${outNo[i]}–${outNo[j]}: в LOAD нет FROM/RESIDENT — проверьте оператор`);
      }
    }
    i = j + 1;
  }
  return out;
}

/**
 * Выравнивание `as [алиас]` колонкой внутри рядов подряд идущих строк
 * (п. 4.4). Строки вне рядов не трогаются.
 */
function alignAsLines(lines) {
  // Плейсхолдер — замаскированное имя в [скобках] или строка: алиас может быть и таким.
  const AS = /^(.*[^\s])\s+([Aa][Ss])\s+(\u0001\d+\u0001|\[.*\]|".*"|'.*'|[A-Za-zА-Яа-яЁё_][\wА-Яа-яЁё]*)\s*([;,]?)$/;
  let i = 0;
  while (i < lines.length) {
    if (!AS.test(lines[i])) { i += 1; continue; }
    let j = i;
    while (j < lines.length && AS.test(lines[j])) j += 1;
    const width = Math.max(...lines.slice(i, j).map((l) => (AS.exec(l) || [])[1].length));
    for (let k = i; k < j; k += 1) {
      const m = AS.exec(lines[k]);
      lines[k] = `${m[1]}${' '.repeat(width - m[1].length)} ${m[2]} ${m[3]}${m[4]}`;
    }
    i = j;
  }
  return lines;
}

/**
 * Делит скрипт на секции по вкладкам ///$tab: «шапка» до первой вкладки
 * (имя «(без вкладки)») + чанк на каждую вкладку (начинается с её маркера).
 * Секции независимы — их можно форматировать по отдельности и склеивать.
 *
 * @param {string} src
 * @returns {{ name: string, from: number, to: number, text: string }[]}
 *   from/to — 1-based границы строк в исходнике (to включительно)
 */
export function splitScriptSections(src) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const sections = [];
  let cur = { name: '(без вкладки)', from: 1, start: 0 };
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^\s*\/\/\/\$tab\s*(.*)$/i);
    if (!m) continue;
    if (cur.start < i) {
      sections.push({ name: cur.name, from: cur.from, to: i, text: lines.slice(cur.start, i).join('\n') });
    } else if (sections.length || cur.name !== '(без вкладки)') {
      // Подряд идущие маркеры без тела — секция-пустышка.
      sections.push({ name: cur.name, from: cur.from, to: i, text: '' });
    }
    cur = { name: (m[1] ?? '').trim() || '(без имени)', from: i + 1, start: i };
  }
  sections.push({
    name: cur.name,
    from: cur.from,
    to: lines.length,
    text: lines.slice(cur.start).join('\n'),
  });
  return sections;
}

/**
 * Частичное форматирование: секции из included форматируются, остальные
 * остаются байт в байт. included = null/undefined — форматируется всё.
 * Предупреждения секций получают префикс «[имя]» (у шапки — без префикса).
 *
 * @param {string} src
 * @param {object} [opts] — настройки formatScriptDetailed
 * @param {Set<string>|string[]|null} [included] — имена секций к форматированию
 * @returns {{ script: string, warnings: string[] }}
 */
export function formatScriptSections(src, opts = {}, included = null) {
  const wanted = included == null
    ? null
    : (included instanceof Set ? included : new Set([...included]));
  const parts = [];
  const warnings = [];
  for (const sec of splitScriptSections(src)) {
    if (wanted && !wanted.has(sec.name)) { parts.push(sec.text); continue; }
    const r = formatScriptDetailed(sec.text, opts);
    parts.push(r.script);
    for (const w of r.warnings) {
      warnings.push(sec.name === '(без вкладки)' ? w : `[${sec.name}] ${w}`);
    }
  }
  return { script: parts.join('\n'), warnings };
}
