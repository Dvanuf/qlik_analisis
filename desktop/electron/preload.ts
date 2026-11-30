/**
 * Preload: безопасный мост между renderer и main.
 * Renderer не имеет доступа к Node — только к этому явному API.
 */
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  appInfo: () => ipcRenderer.invoke('app:info'),
  rulesConfig: () => ipcRenderer.invoke('core:rules-config'),
  saveRulesConfig: (config: unknown) => ipcRenderer.invoke('core:rules-config-save', config),
  exportRulesConfig: () => ipcRenderer.invoke('core:rules-config-export'),
  importRulesConfig: () => ipcRenderer.invoke('core:rules-config-import'),
  exportScript: (payload: { appName?: string; script: string; patch?: { script?: string }; finalScript?: string }) => ipcRenderer.invoke('core:export-script', payload),
  /** История прогонов в локальной базе SQLite. */
  qrsStatus: () => ipcRenderer.invoke('core:qrs-status'),
  qrsSaveSettings: (settings: {
    host?: string; port?: number; certPath?: string; keyPath?: string; enabled?: boolean;
  }) => ipcRenderer.invoke('core:qrs-settings-save', settings),
  historySave: (payload: {
    appId: string; appName?: string; at?: string; score?: number;
    summary?: unknown; findings?: unknown[];
  }) => ipcRenderer.invoke('core:history-save', payload),
  historyList: (opts?: { appId?: string; limit?: number }) => ipcRenderer.invoke('core:history-list', opts ?? {}),
  historyLatest: (opts: { appId: string }) => ipcRenderer.invoke('core:history-latest', opts),
  historyCompare: (opts: { baselineId: number; currentId: number }) => ipcRenderer.invoke('core:history-compare', opts),
  /** Выгрузка плоской таблицы находок в CSV и Excel. */
  exportFindingsCsv: (payload: { rows: Record<string, string | number>[]; fileName?: string }) => ipcRenderer.invoke('core:export-findings-csv', payload),
  exportFindingsXlsx: (payload: { rows: Record<string, string | number>[]; fileName?: string }) => ipcRenderer.invoke('core:export-findings-xlsx', payload),
  /** Выгрузка модели данных приложения в Excel. */
  exportDataModel: (payload: {
    sheets: { name: string; headers: string[]; rows: (string | number)[][] }[];
    fileName?: string;
  }) => ipcRenderer.invoke('core:export-data-model', payload),
  exportRulesCatalog: () => ipcRenderer.invoke('core:export-rules-catalog'),
  /** Содержимое включаемого файла (utf8/cp1251). */
  readTextFile: (path: string) => ipcRenderer.invoke('core:read-text-file', path) as Promise<string>,
  /** Настройки GitLab: конфиг + факт наличия токена. */
  gitlabConfigGet: () => ipcRenderer.invoke('core:gitlab-config-get') as Promise<Record<string, unknown>>,
  gitlabSyncCheck: (payload: { appName: string; script: string; path?: string }) => ipcRenderer.invoke('core:gitlab-sync-check', payload) as Promise<{ ok: boolean; status: string; file?: string; diff?: { type: string; text: string }[]; diffLines?: number; note?: string; truncated?: boolean }>,
  githubSyncConfigGet: () => ipcRenderer.invoke('core:github-sync-config-get') as Promise<Record<string, unknown>>,
  githubSyncConfigSave: (payload: Record<string, unknown>) => ipcRenderer.invoke('core:github-sync-config-save', payload) as Promise<Record<string, unknown>>,
  githubSyncCheck: (payload: { appName: string; script: string; path?: string }) => ipcRenderer.invoke('core:github-sync-check', payload) as Promise<{ ok: boolean; status: string; file?: string; diff?: { type: string; text: string }[]; diffLines?: number; note?: string; truncated?: boolean }>,
  /** Сохранение настроек GitLab + токен. */
  gitlabConfigSave: (payload: Record<string, unknown>) => ipcRenderer.invoke('core:gitlab-config-save', payload) as Promise<Record<string, unknown>>,
  /** Выбор папки репозитория (диалог). */
  pickFolder: () => ipcRenderer.invoke('core:pick-folder') as Promise<string | null>,
  rules: () => ipcRenderer.invoke('core:rules'),
  /** Каталог готовых функций скрипта: список, выгрузка в .qvs, разбор своей библиотеки. */
  library: () => ipcRenderer.invoke('core:library'),
  libraryQvs: (ids: string[]) => ipcRenderer.invoke('core:library-qvs', ids),
  librarySubs: (script: string) => ipcRenderer.invoke('core:library-subs', script),
  analyzeFile: (filePath: string) => ipcRenderer.invoke('core:analyze-file', filePath),
  doctor: (opts: {
    url: string; user?: string; password?: string; qlikUser?: string; insecure?: boolean;
  }) => ipcRenderer.invoke('core:doctor', opts),
  openDialog: () => ipcRenderer.invoke('core:open-dialog'),
  // Мёртвые каналы чтения файла из renderer удалены (аудит 0.30.0) — опасная поверхность.
  listApps: (opts: {
    url: string; cookie?: string; xrfKey?: string; csrfToken?: string;
    user?: string; password?: string; insecure?: boolean;
  }) => ipcRenderer.invoke('core:list-apps', opts),
  analyzeApp: (opts: {
    url: string; appId: string; cookie?: string; xrfKey?: string; csrfToken?: string;
    user?: string; password?: string; insecure?: boolean; platform?: string;
  }) => ipcRenderer.invoke('core:analyze-app', opts),
  /** Открывает окно входа в хаб и возвращает cookie + ключи рукопожатия. */
  openHub: (opts: { hubUrl: string; appId?: string; insecure?: boolean; loginUrl?: string; platform?: 'sense' | 'qv' }) => ipcRenderer.invoke('core:open-hub', opts),
  saveCredentials: (creds: {
    hubUrl: string; cookie: string; xrfKey?: string; csrfToken?: string; at?: string;
  }) => ipcRenderer.invoke('core:save-credentials', creds),
  /** NTLM-вход в QlikView AccessPoint: логин/пароль → cookie сессии (per-host). */
  ntlmLogin: (payload: { loginUrl: string; username: string; domain?: string; password: string; insecure?: boolean }) => ipcRenderer.invoke('core:ntlm-login', payload),
  loadCredentials: (opts?: { host?: string }) => ipcRenderer.invoke('core:load-credentials', opts ?? {}),
  clearCredentials: (opts?: { host?: string }) => ipcRenderer.invoke('core:clear-credentials', opts ?? {}),
  /** Пакетный анализ всех приложений сервера. */
  analyzeAll: (opts: {
    url: string; cookie?: string; xrfKey?: string; csrfToken?: string;
    user?: string; password?: string; insecure?: boolean; platform?: string;
    pauseMs?: number; useCache?: boolean;
    /** Ограничить прогон выбранными приложениями. */
    appIds?: string[];
  }) => ipcRenderer.invoke('core:analyze-all', opts),
  cancelBatch: () => ipcRenderer.invoke('core:cancel-batch'),
  /** Прогресс пакетного анализа: подписка возвращает функцию отписки. */
  onBatchProgress: (cb: (p: {
    phase: string; index: number; total: number; appId?: string;
    title?: string; findings?: number; error?: string; fromCache?: boolean;
  }) => void) => {
    const listener = (_e: unknown, p: {
      phase: string; index: number; total: number; appId?: string;
      title?: string; findings?: number; error?: string; fromCache?: boolean;
    }) => cb(p);
    ipcRenderer.on('batch:progress', listener);
    return () => ipcRenderer.removeListener('batch:progress', listener);
  },
  /** Сохраняет отчёт (HTML + JSON) в «Документы/QlikAnalyzer» и открывает HTML. */
  exportReport: (payload: {
    appName: string; summary: unknown; findings: unknown; patch: unknown; ruleStats: unknown;
  }) => ipcRenderer.invoke('core:export-report', payload),
  /** Сохраняет сводный отчёт по пакетному прогону. */
  /** Этапы анализа приложения: подписка возвращает функцию отписки. */
  onAnalyzeProgress: (cb: (p: { stage: string; detail?: string; appId?: string }) => void) => {
    const listener = (_e: unknown, p: { stage: string; detail?: string; appId?: string }) => cb(p);
    ipcRenderer.on('analyze:progress', listener);
    return () => ipcRenderer.removeListener('analyze:progress', listener);
  },
  /** Пошаговый вывод диагностики: подписка возвращает функцию отписки. */
  onDoctorStep: (cb: (step: { name: string; status: string; detail: string; hint?: string }) => void) => {
    const listener = (_e: unknown, step: { name: string; status: string; detail: string; hint?: string }) => cb(step);
    ipcRenderer.on('doctor:step', listener);
    return () => ipcRenderer.removeListener('doctor:step', listener);
  },
  /** ИИ-слой: состояние провайдеров (без ключей). */
  aiStatus: () => ipcRenderer.invoke('core:ai-status'),
  /** ИИ-слой: сохранение настроек (провайдер, лимиты, режим конфиденциальности). */
  aiSaveSettings: (settings: unknown) => ipcRenderer.invoke('core:ai-settings-save', settings),
  /** ИИ-слой: сохранение ключей провайдеров (в зашифрованном виде). */
  aiSaveKeys: (keys: Record<string, string>) => ipcRenderer.invoke('core:ai-keys-save', keys),
  /** ИИ-слой: удаление ключей провайдеров. */
  aiClearKeys: () => ipcRenderer.invoke('core:ai-keys-clear'),
  /** ИИ-слой: вопрос по результатам анализа. */
  aiAsk: (payload: unknown) => ipcRenderer.invoke('core:ai-ask', payload),
  /** «Отчёт для руководителя»: HTML печатается в PDF и сохраняется в Документы. */
  printReport: (payload: { html: string; appName?: string }) => ipcRenderer.invoke('core:print-report', payload),
  /** ИИ-слой: предложенная версия скрипта загрузки (опционально, уходит к провайдеру). */
  aiRefactor: (payload: unknown) => ipcRenderer.invoke('core:ai-refactor', payload),
  /** ИИ-слой: фактический промпт, который уйдёт модели (для просмотра и правки). */
  aiPrompt: (payload: unknown) => ipcRenderer.invoke('core:ai-prompt', payload),
  /** ИИ-слой: отмена текущего запроса. */
  aiCancel: () => ipcRenderer.invoke('core:ai-cancel'),
  /** ИИ-слой: события прогресса — подписка возвращает функцию отписки. */
  onAiEvent: (cb: (event: { type?: string; message?: string; provider?: string }) => void) => {
    const listener = (_e: unknown, event: { type?: string; message?: string; provider?: string }) => cb(event);
    ipcRenderer.on('ai:event', listener);
    return () => ipcRenderer.removeListener('ai:event', listener);
  },
};

export type QlikAnalyzerApi = typeof api;

contextBridge.exposeInMainWorld('qa', api);
