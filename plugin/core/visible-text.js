// 从模型正文中隔离推理段落：只剥离回答开头的 <think>…</think> 等整段，
// 不处理正文里的字面标签，避免误删模型正在讲解的 HTML/XML 示例。
const THINK_TAGS = ['think', 'thinking', 'reasoning', 'analysis'];

function openingDecision(buf) {
  if (buf.length === 1) return { type: 'wait' };
  if (!/[A-Za-z]/.test(buf[1])) return { type: 'visible' };
  let i = 1;
  while (i < buf.length && /[A-Za-z0-9_-]/.test(buf[i])) i += 1;
  const name = buf.slice(1, i).toLowerCase();
  if (!THINK_TAGS.some(tag => tag.startsWith(name))) return { type: 'visible' };
  if (i === buf.length) return { type: 'wait' };
  const next = buf[i];
  if (next !== '>' && next !== '/' && !/\s/.test(next)) return { type: 'visible' };
  if (!THINK_TAGS.includes(name)) return { type: 'visible' };
  const end = buf.indexOf('>', i);
  if (end < 0) return { type: 'wait' };
  if (/\/\s*$/.test(buf.slice(i, end))) return { type: 'skip', length: end + 1 };
  return { type: 'open', name, length: end + 1 };
}

function closingDecision(buf) {
  // 仅位于回答开头时，空的或不成对的闭合标签视为推理封套，直接跳过。
  if (!buf.startsWith('</')) return { type: 'visible' };
  for (const tag of THINK_TAGS) {
    const close = '</' + tag;
    if (buf.length <= close.length) {
      if (close.startsWith(buf.toLowerCase())) return { type: 'wait' };
      continue;
    }
    if (!buf.toLowerCase().startsWith(close)) continue;
    const after = buf[close.length];
    if (after !== '>' && !/\s/.test(after)) continue;
    const end = buf.indexOf('>', close.length);
    if (end < 0) return { type: 'wait' };
    return { type: 'skip', length: end + 1 };
  }
  return { type: 'visible' };
}

function createVisibleFilter() {
  let mode = 'start'; // start：尚未输出正文；think：正在隔离推理；visible：正文已开始
  let thinkTag = '';
  let buf = '';

  function push(input) {
    if (typeof input !== 'string' || !input) return '';
    buf += input;
    let out = '';
    for (;;) {
      if (mode === 'visible') { out += buf; buf = ''; break; }
      if (mode === 'start') {
        buf = buf.replace(/^\s+/, '');
        if (!buf) break;
        if (buf[0] !== '<') { mode = 'visible'; out += buf; buf = ''; break; }
        const decision = buf[1] === '/' ? closingDecision(buf) : openingDecision(buf);
        if (decision.type === 'wait') break;
        if (decision.type === 'visible') { mode = 'visible'; out += buf; buf = ''; break; }
        buf = buf.slice(decision.length);
        if (decision.type === 'open') { mode = 'think'; thinkTag = decision.name; }
        continue;
      }
      // 推理区内不产生任何输出；只保留可能是闭合标签开头的尾巴。
      const close = '</' + thinkTag;
      const lower = buf.toLowerCase();
      const idx = lower.indexOf(close);
      if (idx < 0) {
        const max = Math.min(close.length - 1, buf.length);
        let keep = 0;
        for (let n = max; n > 0; n -= 1) {
          if (close.startsWith(lower.slice(buf.length - n))) { keep = n; break; }
        }
        buf = keep ? buf.slice(buf.length - keep) : '';
        break;
      }
      const after = idx + close.length;
      if (after >= buf.length) { buf = buf.slice(idx); break; }
      const next = buf[after];
      if (next === '>' || /\s/.test(next)) {
        const end = buf.indexOf('>', after);
        if (end < 0) { buf = buf.slice(idx); break; }
        buf = buf.slice(end + 1);
        mode = 'start';
        thinkTag = '';
        continue;
      }
      // 例如 </thinking> 中包含的 </think 前缀：丢弃这个候选，继续找真正的闭合标签。
      buf = buf.slice(after);
    }
    return out;
  }

  function end() {
    // 若响应停在半个未闭合的推理标签上，不能把残留标签当正文显示。
    buf = '';
    return '';
  }

  return { push, end };
}

function stripLeadingReasoning(text) {
  if (typeof text !== 'string') return '';
  const filter = createVisibleFilter();
  return filter.push(text) + filter.end();
}

module.exports = { createVisibleFilter, stripLeadingReasoning };
