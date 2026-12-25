// uTools preload：只向页面暴露命名空间 zcj 下的有限能力，不暴露 fs 或 child_process。
const { analyzeText, explainWithAi: explainWithAiCore, followUp: followUpCore } = require('./core/orchestrator.js');
const { createDictionaryClient } = require('./core/dictionary.js');
const { sanitizeSettings, DEFAULT_SETTINGS } = require('./core/settings.js');
const { createNativeSpeech } = require('./core/native-speech.js');
const IS_WINDOWS = typeof process !== 'undefined' && process.platform === 'win32';
const STORAGE_KEY = 'zici-ju-shi-yi:settings:v1';
const dictionary = createDictionaryClient();
const nativeSpeech = createNativeSpeech();
let settings = { ...DEFAULT_SETTINGS };
let models = [];
let listener = null;
let enterListener = null;
let activeTaskId = null;
// 一次解读可能并行发起释义和审音两个 AI 请求；全部登记，取消新任务时一并中止。
let activePending = new Set();
let followupTaskId = null;
let followupAbort = null;
let taskSequence = 0;
function storageGet() { try { return utools.dbStorage.getItem(STORAGE_KEY); } catch (_) { return null; } }
function storageSet(value) { try { utools.dbStorage.setItem(STORAGE_KEY, value); return true; } catch (_) { return false; } }
settings = sanitizeSettings(storageGet());
function emit(event) { if (typeof listener === 'function') { try { listener(event); } catch (_) {} } }
function abortActive() {
  const pending = Array.from(activePending);
  activePending.clear();
  pending.forEach((request) => { try { if (request && typeof request.abort === 'function') request.abort(); } catch (_) {} });
}
function abortFollowup() { if (followupAbort) { const fn = followupAbort; followupAbort = null; try { fn(); } catch (_) {} } }
async function init() {
  nativeSpeech.stop();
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
function runTask(execute, taskId, failureMessage) {
  abortActive();
  const id = typeof taskId === 'number' && Number.isFinite(taskId) ? taskId : ++taskSequence;
  activeTaskId = id;
  const aiApi = typeof utools.ai === 'function' ? utools.ai.bind(utools) : null;
  return Promise.resolve().then(() => execute({
    dictionary,
    ai: aiApi,
    getSettings: () => ({ ...settings }),
    shouldAbort: () => activeTaskId === id,
    onEvent: (event) => { if (activeTaskId === id) emit({ ...event, taskId: id }); },
    onPending: (pending) => {
      if (activeTaskId !== id) { try { if (pending && typeof pending.abort === 'function') pending.abort(); } catch (_) {} return; }
      if (pending && typeof pending.abort === 'function') activePending.add(pending);
    },
  })).then((result) => {
    if (activeTaskId === id) { activeTaskId = null; activePending.clear(); }
    return { ...result, taskId: id };
  }).catch((err) => {
    if (activeTaskId === id) { activeTaskId = null; activePending.clear(); }
    return { kind: 'ai-error', taskId: id, message: failureMessage, detail: String(err && err.message || err || '').slice(0, 180) };
  });
}
function analyze(raw, taskId) { return runTask((deps) => analyzeText(raw, deps), taskId, '读解时遇到了意外问题，可以再试一次。'); }
function explainWithAi(raw, taskId) { return runTask((deps) => explainWithAiCore(raw, deps), taskId, 'AI 补充释义时遇到了意外问题，可以再试一次。'); }
// 追问使用独立的取消句柄：关闭聊天或停止追问不会误伤主查询与词典补充。
function followUp(payload, taskId) {
  followupTaskId = null;
  abortFollowup();
  const id = typeof taskId === 'number' && Number.isFinite(taskId) ? taskId : ++taskSequence;
  followupTaskId = id;
  const aiApi = typeof utools.ai === 'function' ? utools.ai.bind(utools) : null;
  return Promise.resolve().then(() => followUpCore(payload, {
    ai: aiApi,
    getSettings: () => ({ ...settings }),
    shouldAbort: () => followupTaskId === id,
    onEvent: (event) => { if (followupTaskId === id) emit({ ...event, taskId: id }); },
    onPending: (pending) => {
      if (followupTaskId !== id) { try { if (pending && typeof pending.abort === 'function') pending.abort(); } catch (_) {} return; }
      followupAbort = () => { if (pending && typeof pending.abort === 'function') pending.abort(); };
    },
  })).then((result) => {
    if (followupTaskId === id) { followupTaskId = null; followupAbort = null; }
    return { ...result, taskId: id };
  }).catch((err) => {
    if (followupTaskId === id) { followupTaskId = null; followupAbort = null; }
    return { kind: 'followup-error', taskId: id, message: 'AI 追问时遇到了意外问题，可以再试一次。', detail: String(err && err.message || err || '').slice(0, 180) };
  });
}
function cancelFollowUp() { followupTaskId = null; abortFollowup(); }
function lookupPublic(term) { return dictionary.lookup(String(term || '').trim()); }
function copyText(text) { try { utools.copyText(String(text == null ? '' : text)); return true; } catch (_) { return false; } }
function openExternal(url) { if (!/^https:\/\/(www\.)?(zdic\.net|moedict\.tw)\//i.test(String(url || ''))) return false; try { utools.shellOpenExternal(String(url)); return true; } catch (_) { return false; } }
// Windows 把朗读文本、语言、词头主读音及可选的逐字对齐读音交给受限的原生语音模块；停止只作用于本插件启动的朗读进程。
// 仅 Windows 暴露原生桥，其余平台由页面继续使用 Web Speech。
function speakText(text, lang, pinyin, readings) { return nativeSpeech.speak(text, lang, pinyin, readings); }
function stopSpeaking() { nativeSpeech.stop(); }
try { if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', stopSpeaking); } catch (_) {}
// 只把「超级面板选中文字」带入插件；从图标或指令进入时的 payload 可能是指令词，绝不当成原文填入。
try {
  if (typeof utools.onPluginEnter === 'function') {
    utools.onPluginEnter((details) => {
      if (typeof enterListener !== 'function') return;
      const type = String(details && details.type || '');
      const selected = type === 'over' || type === 'regex';
      try { enterListener({ type, code: String(details && details.code || ''), payload: selected ? String(details && details.payload || '') : '', selected }); } catch (_) {}
    });
  }
} catch (_) {}
window.zcj = { init, saveSettings, analyze, explainWithAi, followUp, cancelFollowUp, cancel, lookupPublic, copyText, openExternal, ...(IS_WINDOWS ? { speakText, stopSpeaking } : {}), onEvent: (cb) => { listener = typeof cb === 'function' ? cb : null; }, onEnter: (cb) => { enterListener = typeof cb === 'function' ? cb : null; } };
