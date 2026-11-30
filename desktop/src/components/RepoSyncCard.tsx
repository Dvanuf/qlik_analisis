/**
 * Сверка скрипта с эталоном в репозитории (GitLab или GitHub) — одна
 * сворачиваемая карточка НАД скриптом (0.40.0; раньше было две внизу).
 *
 * Эталон ищется по имени приложения; если файла с таким именем нет,
 * появляется поле «путь к файлу» — соответствие запоминается для пары
 * приложение+провайдер и подставляется при следующих сверках.
 */
import { useEffect, useMemo, useState } from 'react';

type CheckResult = {
  ok: boolean;
  status: 'sync' | 'drift' | 'missing' | 'unknown';
  file?: string;
  diff?: { type: string; text: string }[];
  diffLines?: number;
  note?: string;
  truncated?: boolean;
};

type Props = {
  /** Текущий скрипт из view — с ним и сверяемся. */
  script: string;
  /** Имя приложения (по нему ищется эталон по умолчанию). */
  appName: string;
};

const STATUS_PILL: Record<CheckResult['status'], string> = {
  sync: 'ok',
  drift: 'error',
  missing: 'mute',
  unknown: 'mute',
};
const STATUS_TEXT: Record<CheckResult['status'], string> = {
  sync: 'СИНХРОН',
  drift: 'РАСИНХРОН',
  missing: 'файл не найден',
  unknown: 'сверка недоступна',
};

/** Запомненный ручной путь эталона: «provider|имя приложения» → путь. */
const manualPathKey = (provider: string, appName: string) => `qa.sync.path.${provider}.${appName}`;
const readManualPath = (provider: string, appName: string) => {
  try { return localStorage.getItem(manualPathKey(provider, appName)) ?? ''; } catch { return ''; }
};

export default function RepoSyncCard({ script, appName }: Props) {
  const [provider, setProvider] = useState<'gitlab' | 'github'>('gitlab');
  const [open, setOpen] = useState(false);
  const [ghCfg, setGhCfg] = useState<Record<string, string>>({});
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  // Ручной путь: подставляется из памяти, правится при «файл не найден».
  const [manualPath, setManualPath] = useState('');
  const [pathShown, setPathShown] = useState(false);

  useEffect(() => {
    void window.qa.githubSyncConfigGet()
      .then((c) => setGhCfg({
        baseUrl: String(c.baseUrl ?? ''),
        owner: String(c.owner ?? ''),
        repo: String(c.repo ?? ''),
        ref: String(c.ref ?? 'main'),
        token: String(c.token ?? ''),
      }))
      .catch(() => {});
  }, []);

  // При смене приложения подставляем его запомненный путь.
  useEffect(() => {
    setManualPath(readManualPath(provider, appName));
    setPathShown(false);
  }, [provider, appName]);

  const saveGhCfg = async () => {
    try { await window.qa.githubSyncConfigSave(ghCfg); } catch { /* ошибки покажет следующая сверка */ }
  };

  const checkRepo = async () => {
    setLoading(true);
    try {
      if (provider === 'github') await saveGhCfg();
      const payload = { appName, script, path: manualPath.trim() || undefined };
      const res = provider === 'github'
        ? await window.qa.githubSyncCheck(payload)
        : await window.qa.gitlabSyncCheck(payload);
      setCheck(res as CheckResult);
      // Успешная сверка по ручному пути — запоминаем соответствие.
      if ((res as CheckResult).ok && manualPath.trim()) {
        try { localStorage.setItem(manualPathKey(provider, appName), manualPath.trim()); } catch { /* приватный режим */ }
      }
    } catch (err) {
      setCheck({ ok: false, status: 'unknown', note: String((err as Error).message ?? err) });
    } finally {
      setLoading(false);
    }
  };

  // Поле пути показываем: явно, при «файл не найден» или когда путь уже запомнен.
  const showPath = pathShown || check?.status === 'missing' || Boolean(manualPath);
  const diffCount = check?.diff?.length ?? 0;
  const diffBox = useMemo(() => (diffCount > 0 ? (
    <div className="codeview" style={{ maxHeight: 320, overflow: 'auto' }}>
      {check!.diff!.map((d, i) => (
        <div key={i} className={d.type === 'add' ? 'l added' : d.type === 'del' ? 'l removed' : d.type === 'hunk' ? 'l muted' : 'l'}>
          <span className="c" style={{ whiteSpace: 'pre-wrap' }}>{d.text}</span>
        </div>
      ))}
    </div>
  ) : null), [check, diffCount]);

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <button
        className="row"
        style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', padding: 0, alignItems: 'center', gap: 8 }}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <b>Сверка с репозиторием</b>
        <span className="row" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
          {(['gitlab', 'github'] as const).map((p) => (
            <button
              key={p}
              className={`chip${provider === p ? ' active' : ''}`}
              onClick={() => { setProvider(p); setCheck(null); }}
              title={p === 'gitlab' ? 'Эталон в GitLab (папки из карточки включаемых файлов)' : 'Эталон в GitHub (owner/repo)'}
            >
              {p === 'gitlab' ? 'GitLab' : 'GitHub'}
            </button>
          ))}
        </span>
        {check && <span className={`pill ${STATUS_PILL[check.status]}`}>{STATUS_TEXT[check.status]}</span>}
        <span className="grow" />
        <span className="muted small">{open ? 'свернуть ▲' : 'развернуть ▼'}</span>
      </button>

      {open && (
        <>
          {provider === 'gitlab' ? (
            <p className="hint">
              Эталонный .qvs ищется по имени приложения в настроенных папках GitLab
              (карточка «GitLab — включаемые файлы» на «Подключении»).
            </p>
          ) : (
            <>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                <input className="search" style={{ maxWidth: 160 }} placeholder="owner" value={ghCfg.owner ?? ''} onChange={(e) => setGhCfg({ ...ghCfg, owner: e.target.value })} aria-label="GitHub owner" />
                <input className="search" style={{ maxWidth: 200 }} placeholder="repo" value={ghCfg.repo ?? ''} onChange={(e) => setGhCfg({ ...ghCfg, repo: e.target.value })} aria-label="GitHub repo" />
                <input className="search" style={{ maxWidth: 120 }} placeholder="ветка (main)" value={ghCfg.ref ?? ''} onChange={(e) => setGhCfg({ ...ghCfg, ref: e.target.value })} aria-label="Ветка GitHub" />
                <input className="search" style={{ maxWidth: 220 }} placeholder="токен (PAT)" type="password" value={ghCfg.token ?? ''} onChange={(e) => setGhCfg({ ...ghCfg, token: e.target.value })} aria-label="Токен GitHub" />
              </div>
              <p className="hint">Токен хранится зашифрованно (safeStorage).</p>
            </>
          )}

          {showPath && (
            <div className="row" style={{ marginTop: 6 }}>
              <span className="muted small">Путь к эталону (если имя приложения не совпадает с файлом):</span>
              <input
                className="search"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="папка/файл.qvs"
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
                aria-label="Путь к эталонному файлу"
              />
            </div>
          )}

          <div className="row" style={{ marginTop: 8 }}>
            <button className="small" onClick={() => void checkRepo()} disabled={loading || !script.trim()}>
              {loading ? 'Сверяю…' : 'Сверить'}
            </button>
            {!showPath && (
              <button className="small" onClick={() => setPathShown(true)} title="Файл ищется по имени приложения — можно задать путь вручную">
                Указать путь…
              </button>
            )}
          </div>

          {check && !check.ok && <p className="hint" style={{ color: 'var(--warn, #e0a33e)', marginTop: 6 }}>⚠ {check.note}</p>}
          {check?.ok && check.status === 'missing' && (
            <>
              <p className="hint" style={{ marginTop: 6 }}>⚠ {check.note}</p>
              <p className="hint">Укажите путь к файлу выше и нажмите «Сверить».</p>
            </>
          )}
          {check?.ok && check.file && (
            <p className="muted small" style={{ marginTop: 6 }}>
              Эталон: {check.file} · отличий в строках: {check.diffLines ?? 0}{check.truncated ? ' (diff обрезан)' : ''}
            </p>
          )}
          {diffBox}
          {check?.ok && check.status === 'sync' && (
            <p className="small" style={{ color: 'var(--success)', marginTop: 6 }}>
              Скрипт совпадает с эталоном в {provider === 'gitlab' ? 'GitLab' : 'GitHub'}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
