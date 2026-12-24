// 读解编排：字/词先查公开词典；未收录或通道不可用时才请求 AI；整句/段落直接交给 AI。
const { MAX_TEXT_LENGTH, classifyText, buildAnnotation, fillRemotePinyin } = require('./text.js');
const { buildAiOptions, streamAi, describeAiError } = require('./ai.js');
const { sanitizeSettings } = require('./settings.js');
function normalizeInput(raw) { return String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').trim(); }
async function enrichAnnotation(annotation, dictionary) {
  if (!annotation.needsRemote || !annotation.needsRemote.length || !dictionary || typeof dictionary.lookupZdic !== 'function') return annotation;
  const map = {};
  await Promise.all(annotation.needsRemote.map(async (ch) => {
    try { const r = await dictionary.lookupZdic(ch); if (r && r.status === 'found' && r.entry) { const p = r.entry.pinyin || (r.entry.readings && r.entry.readings[0] && r.entry.readings[0].pinyin) || ''; if (p) map[ch] = p; } } catch (_) {}
  }));
  return fillRemotePinyin(annotation, map);
}
async function analyzeText(raw, deps) {
  const d = deps || {};
  const dictionary = d.dictionary;
  const settings = sanitizeSettings(typeof d.getSettings === 'function' ? d.getSettings() : d.settings);
  const emit = typeof d.onEvent === 'function' ? d.onEvent : () => {};
  const shouldAbort = typeof d.shouldAbort === 'function' ? d.shouldAbort : () => true;
  const text = normalizeInput(raw);
  if (!text) return { kind: 'empty' };
  if (Array.from(text).length > MAX_TEXT_LENGTH) return { kind: 'invalid', message: '一次最多解读 ' + MAX_TEXT_LENGTH + ' 个字符，请分段试试。' };
  const classification = classifyText(text);
  const base = { query: text, classification, aiEnabled: settings.aiEnabled };
  if (classification.mode === 'lexical') {
    emit({ type: 'status', stage: 'dictionary', label: '正在查汉典和萌典…' });
    let lookup;
    try { lookup = await dictionary.lookup(classification.term); } catch (err) { lookup = { found: false, reason: 'unavailable', statuses: { zdic: 'error', moedict: 'error' }, notice: '' }; }
    if (!shouldAbort()) return { kind: 'cancelled' };
    if (lookup && lookup.found) {
      return { ...base, kind: 'dictionary', entry: lookup.primary, secondary: lookup.secondary || null, statuses: lookup.statuses, notice: lookup.notice || '' };
    }
    const fallbackReason = lookup && lookup.reason === 'unavailable' ? 'unavailable' : 'miss';
    const annotationReady = enrichAnnotation(buildAnnotation(classification.term || text), dictionary).catch(() => buildAnnotation(classification.term || text));
    if (!settings.aiEnabled) return { ...base, kind: 'needs-ai', reason: 'disabled', fallbackReason, annotation: await annotationReady };
    emit({ type: 'status', stage: 'ai', label: fallbackReason === 'unavailable' ? '词典暂时没连上，正在请 AI 来解释…' : '词典未收录，正在请 AI 来释义…' });
    let streamed = '';
    try {
      const answer = await streamAi(d.ai, buildAiOptions(text, classification, settings), (delta) => { streamed += delta; emit({ type: 'delta', delta }); }, d.onPending);
      if (!shouldAbort()) return { kind: 'cancelled' };
      return { ...base, kind: 'ai', mode: 'lexical', answer: answer.content, model: answer.model || settings.model || '', fallbackReason, statuses: lookup && lookup.statuses, annotation: await annotationReady };
    } catch (err) {
      if (!shouldAbort()) return { kind: 'cancelled' };
      return { ...base, kind: 'ai-error', message: describeAiError(err), detail: String(err && err.message || err || '').slice(0, 180), fallbackReason, annotation: await annotationReady };
    }
  }
  const rawAnnotation = buildAnnotation(text);
  const annotationReady = enrichAnnotation(rawAnnotation, dictionary).catch(() => rawAnnotation);
  if (!settings.aiEnabled) return { ...base, kind: 'needs-ai', reason: 'disabled', fallbackReason: 'passage', annotation: await annotationReady };
  emit({ type: 'status', stage: 'ai', label: classification.type === 'passage' ? '正在读懂这段话…' : '正在琢磨这句话…' });
  try {
    const answer = await streamAi(d.ai, buildAiOptions(text, classification, settings), (delta) => emit({ type: 'delta', delta }), d.onPending);
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { ...base, kind: 'ai', mode: classification.type, answer: answer.content, model: answer.model || settings.model || '', fallbackReason: 'passage', annotation: await annotationReady };
  } catch (err) {
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { ...base, kind: 'ai-error', message: describeAiError(err), detail: String(err && err.message || err || '').slice(0, 180), fallbackReason: 'passage', annotation: await annotationReady };
  }
}
module.exports = { analyzeText, enrichAnnotation, normalizeInput };