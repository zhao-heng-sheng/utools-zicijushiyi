// AI 语义审音：只复核多音字候选，逐项校验；任何异常都保留本地注音。
const { pinyin } = require('../vendor/pinyin-pro.js');
const { convertT2CN, summarizeAnnotation } = require('./text.js');
const { buildPronunciationOptions, streamAi } = require('./ai.js');

// 个别繁体字的多音表与简体常用字表不同；只补充候选，不预设答案。
const READING_ALIASES = { '著': ['着'] };

function reviewError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function normalizeReading(value) {
  return String(value == null ? '' : value).normalize('NFC').trim().toLowerCase();
}

function getReadingOptions(char) {
  const forms = [char, ...(READING_ALIASES[char] || [])];
  try { const simplified = convertT2CN(char); if (simplified) forms.push(simplified); } catch (_) {}
  const found = [];
  for (const form of forms) {
    try {
      const value = pinyin(form, { multiple: true, toneType: 'symbol', v: true });
      const readings = Array.isArray(value) ? value : String(value || '').split(/\s+/);
      readings.forEach((item) => {
        const reading = normalizeReading(item);
        if (reading && !found.includes(reading)) found.push(reading);
      });
    } catch (_) {}
  }
  return found;
}

// 单候选字不存在需要 AI 决定的读音；无候选时完全不发起审音请求。
function collectReviewCandidates(annotation) {
  const tokens = annotation && Array.isArray(annotation.tokens) ? annotation.tokens : [];
  const rows = [];
  tokens.forEach((token, index) => {
    if (!token || !token.isHan) return;
    const options = getReadingOptions(token.text);
    if (options.length <= 1) return;
    rows.push({ index, char: token.text, local: normalizeReading(token.pinyin), options });
  });
  return rows;
}

// 接受纯 JSON 或一轮 Markdown 围栏；一旦没有可用的 adjustments 数组就交由上层回退。
function parsePronunciationReview(content) {
  if (typeof content !== 'string' || !content.trim()) throw reviewError('INVALID_RESPONSE');
  let raw = content.trim().replace(/^\uFEFF/, '');
  const fenced = raw.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i) || raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) raw = fenced[1].trim();
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (_) { parsed = null; }
  if (parsed === null) {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { parsed = JSON.parse(raw.slice(start, end + 1)); } catch (_) { parsed = null; }
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.adjustments)) {
    throw reviewError('INVALID_RESPONSE');
  }
  return parsed.adjustments;
}

function applyPronunciationReview(annotation, adjustments) {
  const sourceTokens = annotation && Array.isArray(annotation.tokens) ? annotation.tokens : null;
  if (!sourceTokens || !Array.isArray(adjustments)) throw reviewError('INVALID_RESPONSE');
  // 正常答复不可能产生海量条目；异常大小的数组直接拒绝，避免无谓处理。
  if (adjustments.length > Math.max(32, sourceTokens.length * 2)) throw reviewError('INVALID_RESPONSE');
  const allowedByIndex = new Map();
  collectReviewCandidates(annotation).forEach((item) => allowedByIndex.set(item.index, new Set(item.options)));
  const proposed = new Map();
  const conflicted = new Set();
  let rejected = 0;
  for (const item of adjustments) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !Number.isInteger(item.index) || item.index < 0 || item.index >= sourceTokens.length) { rejected += 1; continue; }
    const index = item.index;
    const token = sourceTokens[index];
    const char = typeof item.char === 'string' ? item.char.trim().normalize('NFC') : '';
    const target = normalizeReading(item.pinyin);
    const allowed = allowedByIndex.get(index);
    if (!token || !token.isHan || char !== String(token.text || '').normalize('NFC') || !allowed || !allowed.has(target)) { rejected += 1; continue; }
    // 同一位置只能有一个明确读音；即使其中一条恰好等于本地读音，也算冲突。
    if (proposed.has(index)) {
      if (proposed.get(index) !== target) { conflicted.add(index); rejected += 1; }
      continue;
    }
    proposed.set(index, target);
  }
  conflicted.forEach((index) => proposed.delete(index));
  const changes = [];
  const tokens = sourceTokens.map((token, index) => {
    const target = proposed.get(index);
    const from = normalizeReading(token.pinyin);
    if (!target || target === from) return { ...token };
    changes.push({ index, char: token.text, from, to: target });
    return { ...token, pinyin: target };
  });
  return { annotation: summarizeAnnotation(tokens), changes, rejected };
}

function isAbortError(err) {
  return !!(err && (err.name === 'AbortError' || /abort|cancel|取消/i.test(String(err.message || err || ''))));
}

function withReview(annotation, review) {
  return { annotation: { ...annotation, review }, review };
}

function fallback(annotation, reason) {
  return withReview(annotation, { source: 'local', status: 'fallback', reason, changed: 0 });
}

// onPending 交给调用方追踪；审音与正常解读并行时，取消任务必须能中止全部请求。
async function reviewPronunciation(annotation, text, options) {
  const o = options || {};
  const candidates = collectReviewCandidates(annotation);
  if (!candidates.length) {
    return withReview(annotation, { source: 'local', status: 'skipped', reason: 'no-candidates', changed: 0 });
  }
  if (typeof o.shouldAbort === 'function' && !o.shouldAbort()) return fallback(annotation, 'cancelled');
  if (typeof o.ai !== 'function') return fallback(annotation, 'unavailable');
  let content = '';
  try {
    const answer = await streamAi(o.ai, buildPronunciationOptions(String(text == null ? '' : text), candidates, o.settings || {}), null, o.onPending);
    if (typeof o.shouldAbort === 'function' && !o.shouldAbort()) return fallback(annotation, 'cancelled');
    content = answer.content;
  } catch (err) {
    return fallback(annotation, isAbortError(err) ? 'cancelled' : 'request-failed');
  }
  let adjustments;
  try { adjustments = parsePronunciationReview(content); } catch (_) { return fallback(annotation, 'invalid-response'); }
  let applied;
  try { applied = applyPronunciationReview(annotation, adjustments); } catch (_) { return fallback(annotation, 'invalid-response'); }
  if (!applied.changes.length && applied.rejected > 0) return fallback(annotation, 'rejected');
  const review = { source: 'ai', status: applied.changes.length ? 'applied' : 'unchanged', changed: applied.changes.length };
  // 保存已通过校验的校正项，供后续释义与朗读引用；无效或冲突的候选不会进入这里。
  if (applied.changes.length) review.corrections = applied.changes.map((item) => ({ ...item }));
  if (applied.rejected > 0) review.rejected = applied.rejected;
  return withReview(applied.annotation, review);
}

module.exports = { buildPronunciationOptions, getReadingOptions, collectReviewCandidates, parsePronunciationReview, applyPronunciationReview, reviewPronunciation };
