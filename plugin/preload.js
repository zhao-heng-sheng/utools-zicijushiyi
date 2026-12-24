// uTools preload：只向页面暴露命名空间 zcj 下的有限能力，不暴露 fs 或 child_process。
const { analyzeText } = require('./core/orchestrator.js');
const { createDictionaryClient } = require('./core/dictionary.js');
const { sanitizeSettings, DEFAULT_SETTINGS } = require('./core/settings.js');
const STORAGE_KEY = 'zici-ju-shi-yi:settings:v1';
const dictionary = createDictionaryClient();
let settings = { ...DEFAULT_SETTINGS };
let models = [];
let listener = null;
let enterListener = null;
let activeTaskId = null;
let activeAbort = null;
let taskSequence = 0;
function storageGet() { try { return utools.dbStorage.getItem(STORAGE_KEY); } catch (_) { return null; } }
function storageSet(value) { try { utools.dbStorage.setItem(STORAGE_KEY, value); return true; } catch (_) { return false; } }
settings = sanitizeSettings(storageGet());
function emit(event) { if (typeof listener === 'function') { try { listener(event); } catch (_) {} } }
function abortActive() { if (activeAbort) { const fn = activeAbort; activeAbort = null; try { fn(); } catch (_) {} } }
async function init() {
  settings = sanitizeSettings(storageGet());
  models = [];
  try {
    if (typeof utools.allAiModels === 'function') {
      const list = await utools.allAiModels();
      if (Array.isArray(list)) models = list.filter((m) => m && m.id).map((m) => ({ id: String(m.id), label: String(m.label || m.id) }));
    }
  } catch (_) {}
  return { settings: { ...settings }, models };
}
function saveSettings(patch) {
  settings = sanitizeSettings(patch, settings);
  storageSet({ ...settings });
  return { ...settings };
}
function cancel() { activeTaskId = null; abortActive(); }
function analyze(raw, taskId) {
  abortActive();
  const id = typeof taskId === 'number' && Number.isFinite(taskId) ? taskId : ++taskSequence;
  activeTaskId = id;
  const aiApi = typeof utools.ai === 'function' ? utools.ai.bind(utools) : null;
  return analyzeText(raw, {
    dictionary,
    ai: aiApi,
    getSettings: () => ({ ...settings }),
    shouldAbort: () => activeTaskId === id,
    onEvent: (event) => { if (activeTaskId === id) emit({ ...event, taskId: id }); },
    onPending: (pending) => {
      if (activeTaskId !== id) { try { if (pending && typeof pending.abort === 'function') pending.abort(); } catch (_) {} return; }
      activeAbort = () => { if (pending && typeof pending.abort === 'function') pending.abort(); };
    },
  }).then((result) => {
    if (activeTaskId === id) { activeTaskId = null; activeAbort = null; }
    return { ...result, taskId: id };
  }).catch((err) => {
    if (activeTaskId === id) { activeTaskId = null; activeAbort = null; }
    return { kind: 'ai-error', taskId: id, message: '读解时遇到了意外问题，可以再试一次。', detail: String(err && err.message || err || '').slice(0, 180) };
  });
}
function lookupPublic(term) { return dictionary.lookup(String(term || '').trim()); }
function copyText(text) { try { utools.copyText(String(text == null ? '' : text)); return true; } catch (_) { return false; } }
function openExternal(url) { if (!/^https:\/\/(www\.)?(zdic\.net|moedict\.tw)\//i.test(String(url || ''))) return false; try { utools.shellOpenExternal(String(url)); return true; } catch (_) { return false; } }
// 只把「超级面板选中文字」带入插件；从图标或指令进入时的 payload 可能是指令词，绝不当成原文填入。
try {
  if (typeof utools.onPluginEnter === 'function') {
    utools.onPluginEnter((details) => {
      if (typeof enterListener !== 'function') return;
      const type = String(details && details.type || '');
      const selected = type === 'over' || type === 'regex';
      try { enterListener({ type, code: String(details && details.code || ''), payload: selected ? String(details && details.payload || '') : '' }); } catch (_) {}
    });
  }
} catch (_) {}
window.zcj = { init, saveSettings, analyze, cancel, lookupPublic, copyText, openExternal, onEvent: (cb) => { listener = typeof cb === 'function' ? cb : null; }, onEnter: (cb) => { enterListener = typeof cb === 'function' ? cb : null; } };
