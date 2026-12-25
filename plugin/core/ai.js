const { buildPassageMessages, buildLexicalMessages, buildDictionaryExplainMessages, buildFollowUpMessages, buildPronunciationMessages } = require('./prompts.js');
const { createVisibleFilter, stripLeadingReasoning } = require('./visible-text.js');

function buildAiOptions(text, classification, settings, annotation) {
  const s = settings || {};
  const promptOptions = classification.mode === 'lexical'
    ? { english: s.showEnglish !== false, synonyms: s.showSynonyms !== false, related: s.showRelated !== false }
    : { english: s.showEnglish !== false };
  const review = annotation && annotation.review;
  if (review && review.source === 'ai' && Array.isArray(review.corrections) && review.corrections.length) {
    promptOptions.pronunciationCorrections = review.corrections;
  }
  const messages = classification.mode === 'lexical' ? buildLexicalMessages(classification.term || text, promptOptions) : buildPassageMessages(text, promptOptions);
  const options = { messages };
  if (s.model) options.model = s.model;
  if (!s.deepThinking) options.reasoning_effort = 'none';
  return options;
}

function buildDictionaryAiOptions(text, settings) {
  const s = settings || {};
  const messages = buildDictionaryExplainMessages(text, { english: s.showEnglish !== false, synonyms: s.showSynonyms !== false, related: s.showRelated !== false });
  const options = { messages };
  if (s.model) options.model = s.model;
  if (!s.deepThinking) options.reasoning_effort = 'none';
  return options;
}

function buildFollowUpOptions(payload, settings) {
  const p = payload || {};
  const s = settings || {};
  const messages = buildFollowUpMessages(p.context || {}, p.history, p.question);
  const options = { messages };
  if (s.model) options.model = s.model;
  if (!s.deepThinking) options.reasoning_effort = 'none';
  return options;
}

// 审音只接收原文与本地候选，不沿用释义输出；由 orchestrator 另行安排调用。
function buildPronunciationOptions(text, candidates, settings) {
  const s = settings || {};
  const options = { messages: buildPronunciationMessages(text, candidates) };
  if (s.model) options.model = s.model;
  if (!s.deepThinking) options.reasoning_effort = 'none';
  return options;
}

async function streamAi(aiApi, options, onDelta, onPending) {
  if (typeof aiApi !== 'function') throw new Error('AI_UNAVAILABLE');
  let rawStreamed = '';
  let visibleStreamed = '';
  const visibleFilter = createVisibleFilter();
  const callback = (chunk) => {
    // reasoning_content 等独立推理字段永不进入 UI；兼容字符串和 Message 两种分片。
    const piece = typeof chunk === 'string' ? chunk : (chunk && typeof chunk.content === 'string' ? chunk.content : '');
    if (!piece) return;
    let rawDelta = piece;
    // 兼容增量分片和累计快照两种流式返回；比较原始内容，不能用过滤后的长度。
    if (rawStreamed && piece.startsWith(rawStreamed)) rawDelta = piece.slice(rawStreamed.length);
    if (!rawDelta) return;
    rawStreamed += rawDelta;
    const visibleDelta = visibleFilter.push(rawDelta);
    if (!visibleDelta) return;
    visibleStreamed += visibleDelta;
    if (typeof onDelta === 'function') { try { onDelta(visibleDelta); } catch (_) {} }
  };
  const pending = aiApi(options, callback);
  if (typeof onPending === 'function') { try { onPending(pending); } catch (_) {} }
  const result = await pending;
  // 最终结果以完整 Message 为准，重新过滤可消除流式半标签和累计/增量差异。
  const hasFinalContent = result && typeof result.content === 'string' && result.content.trim();
  const finalText = hasFinalContent ? stripLeadingReasoning(result.content).trim() : visibleStreamed.trim();
  if (!finalText) throw new Error('AI_EMPTY');
  return { content: finalText, model: result && result.model ? String(result.model) : '' };
}

function describeAiError(err) {
  const raw = String(err && err.message || err || '').trim();
  if (/AI_UNAVAILABLE|not a function|is not defined/i.test(raw)) return '这个版本的 uTools 没有提供内置 AI，升级后可以在设置里重新开启。';
  if (/abort|cancel|取消/i.test(raw) || (err && err.name === 'AbortError')) return '这次回答已取消。';
  if (/AI_EMPTY/i.test(raw)) return 'AI 这次没有给出内容，可以再试一次。';
  if (/timeout|超时|ETIMEDOUT/i.test(raw)) return 'AI 等得有点久，可以稍后再试。';
  if (/network|fetch|offline|网络|ECONN|ENOTFOUND/i.test(raw)) return '网络似乎没有连上，检查网络后再试一次。';
  return 'AI 这次没有顺利回答，可以稍后再试一次。';
}

module.exports = { buildAiOptions, buildDictionaryAiOptions, buildFollowUpOptions, buildPronunciationOptions, streamAi, describeAiError };
