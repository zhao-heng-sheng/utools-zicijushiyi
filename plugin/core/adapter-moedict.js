// 萌典公开数据适配：将繁体原词与释义转为简体呈现，同时保留原读音。
const { convertT2CN, isHan } = require('./text.js');
let convertCN2T = (s) => s;
try { const oc = require('../vendor/opencc-cn2t.js'); if (oc && typeof oc.Converter === 'function') convertCN2T = oc.Converter({ from: 'cn', to: 'tw' }); } catch (_) {}
function asArray(v) { if (v == null) return []; return Array.isArray(v) ? v : [v]; }
function cleanText(v, title) { return convertT2CN(String(v == null ? '' : v)).replace(/<[^>]*>/g, '').replace(/～/g, title).replace(/\s+/g, ' ').trim(); }
function parseMoedict(data, query) {
  if (!data || !Array.isArray(data.heteronyms)) return null;
  const rawTitle = String(data.title || query || '').trim();
  const title = convertT2CN(rawTitle);
  const readings = [];
  const near = []; const opposite = [];
  const collect = (raw, target) => {
    for (const part of asArray(raw)) {
      for (const token of String(part == null ? '' : part).split(/[，,、;；]/)) {
        const w = cleanText(token, title);
        if (w && !target.includes(w)) target.push(w);
      }
    }
  };
  for (const h of data.heteronyms) {
    if (!h || !Array.isArray(h.definitions)) continue;
    const definitions = [];
    for (const d of h.definitions) {
      if (!d) continue;
      const body = cleanText(d.def, title);
      if (!body) continue;
      const item = { pos: convertT2CN(String(d.type || '')), text: body };
      const examples = asArray(d.example).map((x) => cleanText(x, title)).filter(Boolean);
      const quotes = asArray(d.quote).map((x) => cleanText(x, title)).filter(Boolean);
      if (examples.length) item.examples = examples;
      if (quotes.length) item.quotes = quotes;
      definitions.push(item);
      collect(d.synonyms, near); collect(d.antonyms, opposite);
    }
    if (definitions.length) readings.push({ pinyin: String(h.pinyin || '').trim(), zhuyin: String(h.bopomofo || '').trim(), definitions });
  }
  if (!readings.length) return null;
  const kind = Array.from(title).length === 1 && isHan(title) ? 'char' : 'word';
  return { source: 'moedict', kind, title, originalTitle: rawTitle, pinyin: readings[0].pinyin, readings, url: 'https://www.moedict.tw/' + encodeURIComponent(rawTitle), ...(near.length || opposite.length ? { synonyms: { near, opposite } } : {}) };
}
module.exports = { parseMoedict, convertCN2T };
