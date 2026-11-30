/**
 * GitHub-провайдер сверки: поиск файла в дереве репозитория.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findGitHubFile } from '../src/verify/github-sync.js';

test('findGitHubFile: точное имя, подкаталог, отсутствие', () => {
  const paths = ['qlik-sense/03_Load_Layer/продажи.qvs', 'docs/readme.md'];
  assert.equal(findGitHubFile(paths, 'Продажи')?.file, 'qlik-sense/03_Load_Layer/продажи.qvs');
  assert.equal(findGitHubFile(paths, 'Скрипт'), null);
  assert.equal(findGitHubFile([], 'Продажи'), null);
});

/* ── Этап 6.3: сетевые функции на локальной заглушке ──────────────────────
 * Раньше fetch* не запускались ни против одного сервера. Заглушка на
 * 127.0.0.1 ловит реальные запросы node:http — как их делает провайдер. */

import { createServer } from 'node:http';
import { fetchGitHubTree, fetchGitHubFileText } from '../src/verify/github-sync.js';

test('fetchGitHub* на заглушке: дерево, содержимое, 404, 401', async () => {
  const etalon = 'Продажи:\nLOAD Код, Сумма FROM x;';
  const server = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/repos/o/r/git/trees/main') {
      if (u.searchParams.get('recursive') !== '1') { res.writeHead(400); res.end('no recursive'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tree: [
        { type: 'blob', path: 'scripts/Продажи.qvs' },
        { type: 'tree', path: 'scripts' },
        { type: 'blob', path: 'docs/readme.md' },
      ] }));
      return;
    }
    if (u.pathname.startsWith('/repos/o/r/contents/')) {
      if ((req.headers.authorization ?? '') !== 'Bearer t1') { res.writeHead(401); res.end('bad token'); return; }
      if (u.pathname.includes(encodeURIComponent('scripts/Нет.qvs'))) { res.writeHead(404); res.end('nope'); return; }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(etalon);
      return;
    }
    res.writeHead(404); res.end('unknown route');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const tree = await fetchGitHubTree({ baseUrl: base, owner: 'o', repo: 'r', ref: 'main' });
    assert.ok(tree.ok, `дерево не прочитано: ${tree.notes.join('; ')}`);
    assert.ok(tree.paths.includes('scripts/Продажи.qvs'), 'в дереве нет эталона');
    assert.ok(!tree.paths.includes('scripts'), 'каталог попал в пути как файл');

    const raw = await fetchGitHubFileText({ baseUrl: base, owner: 'o', repo: 'r', ref: 'main', path: 'scripts/Продажи.qvs', token: 't1' });
    assert.ok(raw.ok, `файл не прочитан: ${raw.note}`);
    assert.equal(raw.content, etalon, 'содержимое не совпало байт в байт');

    const missing = await fetchGitHubFileText({ baseUrl: base, owner: 'o', repo: 'r', ref: 'main', path: 'scripts/Нет.qvs', token: 't1' });
    assert.ok(!missing.ok, '404 не распознан');
    assert.ok(missing.note.includes('HTTP 404'), `в примечании нет HTTP 404: ${missing.note}`);

    const denied = await fetchGitHubFileText({ baseUrl: base, owner: 'o', repo: 'r', ref: 'main', path: 'scripts/Продажи.qvs', token: 'wrong' });
    assert.ok(!denied.ok, '401 не распознан');
    assert.ok(denied.note.includes('HTTP 401'), `в примечании нет HTTP 401: ${denied.note}`);
  } finally {
    server.close();
  }
});
