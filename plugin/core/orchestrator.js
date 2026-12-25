// 读解编排：字/词先查公开词典；未收录或通道不可用时才请求 AI；整句/段落直接交给 AI。
const { MAX_TEXT_LENGTH, classifyText, buildAnnotation, fillRemotePinyin } = require('./text.js');
const { buildAiOptions, buildDictionaryAiOptions, buildFollowUpOptions, streamAi, describeAiError } = require('./ai.js');
const { sanitizeSettings } = require('./settings.js');
const { reviewPronunciation } = require('./pronunciation.js');
function normalizeInput(raw) { return String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').trim(); }
async function enrichAnnotation(annotation, dictionary) {
  if (!annotation.needsRemote || !annotation.needsRemote.length || !dictionary || typeof dictionary.lookupZdic !== 'function') return annotation;
  const map = {};
  await Promise.all(annotation.needsRemote.map(async (ch) => {
    try { const r = await dictionary.lookupZdic(ch); if (r && r.status === 'found' && r.entry) { const p = r.entry.pinyin || (r.entry.readings && r.entry.readings[0] && r.entry.readings[0].pinyin) || ''; if (p) map[ch] = p; } } catch (_) {}
  }));
  return fillRemotePinyin(annotation, map);
}
// 注音先取本地结果；只有用户开启语义审音且存在多音候选时才附带请求 AI。
// 字词还须由词典明确确认未收录；整句/段落本就不查词条，不受此限制。
// 审音失败只降级读音，不阻断原有词典补充、释义或取消流程。
async function prepareAnnotation(rawAnnotation, text, deps, settings, options) {
  const d = deps || {};
  const local = await enrichAnnotation(rawAnnotation, d.dictionary).catch(() => rawAnnotation);
  if (!settings || settings.semanticPinyin !== true) return local;
  if (options && options.allowReview === false) return local;
  try {
    const result = await reviewPronunciation(local, text, { ai: d.ai, settings, shouldAbort: d.shouldAbort, onPending: d.onPending });
    return result.annotation;
  } catch (_) {
    return { ...local, review: { source: 'local', status: 'fallback', reason: 'internal-error', changed: 0 } };
  }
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
    const term = classification.term || text;
    // 任一词典查到都直接采用词典读音；双通道异常不等同于未收录，同样不发起审音。
    const allowReview = !!(lookup && lookup.confirmedMiss === true);
    const annotationReady = prepareAnnotation(buildAnnotation(term), term, d, settings, { allowReview });
    const finish = async (result, resolvedAnnotation) => {
      const annotation = resolvedAnnotation === undefined ? await annotationReady : resolvedAnnotation;
      if (!shouldAbort()) return { kind: 'cancelled' };
      return { ...result, annotation };
    };
    if (!settings.aiEnabled) return finish({ ...base, kind: 'needs-ai', reason: 'disabled', fallbackReason });
    emit({ type: 'status', stage: 'ai', label: fallbackReason === 'unavailable' ? '词典暂时没连上，正在请 AI 来解释…' : '词典未收录，正在请 AI 来释义…' });
    // 启用审音时先得到已校验的校正项，再让释义采用同一读音；审音不可用则按本地结果继续。
    let resolvedAnnotation;
    if (settings.semanticPinyin === true && allowReview) {
      resolvedAnnotation = await annotationReady;
      if (!shouldAbort()) return { kind: 'cancelled' };
    }
    let streamed = '';
    try {
      const answer = await streamAi(d.ai, buildAiOptions(text, classification, settings, resolvedAnnotation), (delta) => { streamed += delta; emit({ type: 'delta', delta }); }, d.onPending);
      if (!shouldAbort()) return { kind: 'cancelled' };
      return finish({ ...base, kind: 'ai', mode: 'lexical', answer: answer.content, model: answer.model || settings.model || '', fallbackReason, statuses: lookup && lookup.statuses }, resolvedAnnotation);
    } catch (err) {
      if (!shouldAbort()) return { kind: 'cancelled' };
      return finish({ ...base, kind: 'ai-error', message: describeAiError(err), detail: String(err && err.message || err || '').slice(0, 180), fallbackReason }, resolvedAnnotation);
    }
  }
  const rawAnnotation = buildAnnotation(text);
  // 整句和段落不属于词典词条，本地先注音；开启开关后仍按语境复核。
  const annotationReady = prepareAnnotation(rawAnnotation, text, d, settings);
  // 未启用审音时释义可先开始，结束仍等注音落定；启用时先完成审音，再把已校验的校正交给释义。
  const finish = async (result, resolvedAnnotation) => {
    const annotation = resolvedAnnotation === undefined ? await annotationReady : resolvedAnnotation;
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { ...result, annotation };
  };
  if (!settings.aiEnabled) return finish({ ...base, kind: 'needs-ai', reason: 'disabled', fallbackReason: 'passage' });
  emit({ type: 'status', stage: 'ai', label: classification.type === 'passage' ? '正在读懂这段话…' : '正在琢磨这句话…' });
  let resolvedAnnotation;
  if (settings.semanticPinyin === true) {
    resolvedAnnotation = await annotationReady;
    if (!shouldAbort()) return { kind: 'cancelled' };
  }
  try {
    const answer = await streamAi(d.ai, buildAiOptions(text, classification, settings, resolvedAnnotation), (delta) => emit({ type: 'delta', delta }), d.onPending);
    if (!shouldAbort()) return { kind: 'cancelled' };
    return finish({ ...base, kind: 'ai', mode: classification.type, answer: answer.content, model: answer.model || settings.model || '', fallbackReason: 'passage' }, resolvedAnnotation);
  } catch (err) {
    if (!shouldAbort()) return { kind: 'cancelled' };
    return finish({ ...base, kind: 'ai-error', message: describeAiError(err), detail: String(err && err.message || err || '').slice(0, 180), fallbackReason: 'passage' }, resolvedAnnotation);
  }
}

// 公共词典命中后的「让 AI 补充释义」：由用户明确点击触发，不查词典，也不受自动兜底开关限制。
async function explainWithAi(raw, deps) {
  const d = deps || {};
  const settings = sanitizeSettings(typeof d.getSettings === 'function' ? d.getSettings() : d.settings);
  const emit = typeof d.onEvent === 'function' ? d.onEvent : () => {};
  const shouldAbort = typeof d.shouldAbort === 'function' ? d.shouldAbort : () => true;
  const text = normalizeInput(raw);
  if (!text) return { kind: 'empty' };
  if (Array.from(text).length > MAX_TEXT_LENGTH) return { kind: 'invalid', message: '一次最多解读 ' + MAX_TEXT_LENGTH + ' 个字符，请分段试试。' };
  const classification = classifyText(text);
  const base = { query: text, classification, aiEnabled: settings.aiEnabled, supplement: true, purpose: 'dictionary-explanation' };
  emit({ type: 'status', stage: 'ai', label: '正在请 AI 补充释义…' });
  try {
    const answer = await streamAi(d.ai, buildDictionaryAiOptions(text, settings), (delta) => emit({ type: 'delta', delta }), d.onPending);
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { ...base, kind: 'ai', mode: 'lexical', answer: answer.content, model: answer.model || settings.model || '' };
  } catch (err) {
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { ...base, kind: 'ai-error', message: describeAiError(err), detail: String(err && err.message || err || '').slice(0, 180) };
  }
}
const MAX_FOLLOWUP_LENGTH = 1000;

// 右侧追问：连续多轮问答，沿用当前释义上下文；由用户明确发送，不受自动兜底开关限制。
async function followUp(payload, deps) {
  const d = deps || {};
  const p = payload && typeof payload === 'object' ? payload : {};
  const settings = sanitizeSettings(typeof d.getSettings === 'function' ? d.getSettings() : d.settings);
  const emit = typeof d.onEvent === 'function' ? d.onEvent : () => {};
  const shouldAbort = typeof d.shouldAbort === 'function' ? d.shouldAbort : () => true;
  const question = normalizeInput(p.question);
  if (!question) return { kind: 'empty', message: '先输入想继续问的问题。' };
  if (Array.from(question).length > MAX_FOLLOWUP_LENGTH) return { kind: 'invalid', message: '一次追问最多 ' + MAX_FOLLOWUP_LENGTH + ' 个字符，请精简后再试。' };
  if (!p.context || typeof p.context !== 'object' || !normalizeInput(p.context.query)) {
    return { kind: 'followup-error', message: '当前没有可追问的释义内容，请先查词或解读。', detail: 'FOLLOWUP_CONTEXT_MISSING' };
  }
  emit({ type: 'status', stage: 'ai', label: '正在请 AI 继续解释…' });
  try {
    const answer = await streamAi(d.ai, buildFollowUpOptions({ context: p.context, history: p.history, question }, settings), (delta) => emit({ type: 'delta', delta }), d.onPending);
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { kind: 'followup', mode: 'followup', query: normalizeInput(p.context.query), question, answer: answer.content, model: answer.model || settings.model || '' };
  } catch (err) {
    if (!shouldAbort()) return { kind: 'cancelled' };
    return { kind: 'followup-error', message: describeAiError(err), detail: String(err && err.message || err || '').slice(0, 180) };
  }
}
module.exports = { analyzeText, explainWithAi, followUp, enrichAnnotation, prepareAnnotation, normalizeInput };
