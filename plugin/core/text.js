// 文本分类、拼音标注与生僻字基线（不依赖任何 uTools API，可在 Node 中独立测试）。
const { pinyin } = require('../vendor/pinyin-pro.js');
const { COMMON_SET } = require('./common-hanzi.js');
let convertT2CN = (s) => s;
try {
  const oc = require('../vendor/opencc-t2cn.js');
  if (oc && typeof oc.Converter === 'function') convertT2CN = oc.Converter({ from: 't', to: 'cn' });
} catch (_) { /* 缺少简繁表时仍可处理简体 */ }
const HAN_RE = /\p{Script=Han}/u;
const MAX_TEXT_LENGTH = 3000;
function isHan(ch) { return typeof ch === 'string' && HAN_RE.test(ch); }
function isCommonHan(ch) {
  if (COMMON_SET.has(ch)) return true;
  try { return COMMON_SET.has(convertT2CN(ch)); } catch (_) { return false; }
}
function classifyText(raw) {
  const text = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').trim();
  if (!text) return { mode: 'empty', type: 'empty', label: '等待输入', term: '' };
  const chars = Array.from(text);
  const compact = chars.filter((ch) => !/\s/.test(ch)).join('');
  const lexicalChars = Array.from(compact);
  const pureChinese = lexicalChars.every((ch) => HAN_RE.test(ch) || ch === '·');
  if (pureChinese && lexicalChars.length >= 1 && lexicalChars.length <= 12) {
    return { mode: 'lexical', type: lexicalChars.length === 1 ? 'char' : 'lexical', label: lexicalChars.length === 1 ? '单字' : '字词', term: compact };
  }
  const hasHan = chars.some((ch) => HAN_RE.test(ch));
  if (!hasHan) return { mode: 'ai', type: 'other', label: '文本', term: null };
  const type = text.includes('\n') || chars.length > 72 ? 'passage' : 'sentence';
  return { mode: 'ai', type, label: type === 'passage' ? '段落' : '整句', term: null };
}
function buildAnnotation(text) {
  const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const chars = Array.from(source);
  let rows = [];
  // 先转为简体再取拼音，词语读音才不会被繁体字形干扰（如「銀行」应读 yín háng）。
  const readingText = convertT2CN(source);
  const readingChars = Array.from(readingText);
  try { rows = pinyin(readingText, { type: 'all', toneType: 'symbol', v: true }) || []; } catch (_) { rows = []; }
  const tokens = chars.map((ch, index) => {
    const row = readingChars.length === chars.length ? rows[index] : null;
    const han = isHan(ch);
    const localPinyin = han && row && row.result !== row.origin ? (row.pinyin || row.result || '') : '';
    const rare = han && !isCommonHan(ch);
    return { text: ch, pinyin: localPinyin, isHan: han, rare, index };
  });
  return summarizeAnnotation(tokens);
}
function summarizeAnnotation(tokens) {
  const seenRare = new Set();
  const rareChars = [];
  const needsRemote = [];
  let hanCount = 0;
  for (const token of tokens) {
    if (token.isHan) hanCount += 1;
    if (token.rare && !seenRare.has(token.text)) {
      seenRare.add(token.text);
      rareChars.push({ char: token.text, pinyin: token.pinyin || '', count: 0 });
      if (!token.pinyin && needsRemote.length < 16) needsRemote.push(token.text);
    }
    if (token.rare) {
      const item = rareChars.find((x) => x.char === token.text);
      if (item) item.count += 1;
    }
  }
  return { tokens, hanCount, rareCount: tokens.filter((t) => t.rare).length, rareChars, needsRemote };
}
function fillRemotePinyin(annotation, remoteMap) {
  const map = remoteMap || {};
  const tokens = annotation.tokens.map((t) => t.rare && !t.pinyin && map[t.text] ? { ...t, pinyin: map[t.text] } : { ...t });
  return summarizeAnnotation(tokens);
}
function pinyinSyllables(pinyinText) {
  return String(pinyinText || '').trim().split(/\s+/).filter(Boolean);
}
function rubyForTerm(term, pinyinText) {
  const chars = Array.from(String(term || ''));
  let syllables = pinyinSyllables(pinyinText);
  let parsed = [];
  if (syllables.length !== chars.length) {
    try { parsed = pinyin(chars.join(''), { type: 'array', toneType: 'symbol', v: true }) || []; } catch (_) { parsed = []; }
  }
  return chars.map((ch, i) => ({
    text: ch,
    isHan: HAN_RE.test(ch),
    pinyin: HAN_RE.test(ch) ? (syllables[i] || parsed[i] || '') : '',
  }));
}
module.exports = { MAX_TEXT_LENGTH, isHan, isCommonHan, convertT2CN, classifyText, buildAnnotation, summarizeAnnotation, fillRemotePinyin, rubyForTerm, pinyinSyllables };