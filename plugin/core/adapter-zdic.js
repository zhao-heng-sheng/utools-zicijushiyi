// 汉典公开网页的容错解析器。只把页面当数据处理，不执行其中任何脚本或指令。
const ZDIC_ORIGIN = 'https://www.zdic.net';
function zdicUrl(term) { return ZDIC_ORIGIN + '/hans/' + encodeURIComponent(term); }
function decodeEntities(s) {
  return String(s).replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (_) { return ''; } })
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(parseInt(n, 10)); } catch (_) { return ''; } })
    .replace(/&nbsp;/gi, ' ').replace(/&ensp;|&emsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
}
function stripHtml(html) {
  return decodeEntities(String(html || '').replace(/<(script|style|svg|button|template)\b[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|div|li|section|h[1-6]|tr|td|dd|dt)>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}
function section(html, id) {
  const re = new RegExp('<section\\b[^>]*\\bid=["\']' + id + '["\'][^>]*>([\\s\\S]*?)<\\/section>', 'i');
  const m = String(html || '').match(re);
  return m ? m[1] : '';
}
function splitBlocks(html, cls) {
  const re = new RegExp('<div[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>', 'g');
  const marks = Array.from(String(html || '').matchAll(re));
  return marks.map((m, i) => String(html).slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : undefined));
}
function leaf(html, cls, tag) {
  const t = tag || '[a-z0-9]+';
  const re = new RegExp('<' + t + '\\b[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/' + (tag || t) + '>', 'i');
  const m = String(html || '').match(re);
  return m ? stripHtml(m[1]) : '';
}
function allLeaf(html, cls, tag) {
  const re = new RegExp('<' + (tag || 'span') + '\\b[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/' + (tag || 'span') + '>', 'gi');
  return Array.from(String(html || '').matchAll(re)).map((m) => stripHtml(m[1])).filter(Boolean);
}
function readHtml(html, cls) {
  const re = new RegExp('<([a-z0-9]+)\\b[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/\\1>', 'i');
  const m = String(html || '').match(re);
  return m ? stripHtml(m[2]) : '';
}
function mergeReadings(readings) {
  const out = [];
  for (const item of readings) {
    if (!item || (!item.pinyin && (!item.definitions || !item.definitions.length))) continue;
    const found = out.find((x) => x.pinyin && x.pinyin === item.pinyin);
    if (found) { found.definitions.push(...(item.definitions || [])); if (!(found.examples && found.examples.length) && item.examples && item.examples.length) found.examples = item.examples; }
    else out.push({ pinyin: item.pinyin || '', definitions: item.definitions || [], ...(item.examples && item.examples.length ? { examples: item.examples } : {}) });
  }
  return out;
}
function parseXxjs(body, fallbackPinyin) {
  const groups = splitBlocks(body, 'xxjs-reading-head');
  const readings = [];
  for (const block of groups) {
    const readingPinyin = leaf(block, 'xxjs-reading__py') || fallbackPinyin || '';
    const definitions = [];
    const itemRe = /<li\b[^>]*class="[^"]*\bxxjs-item\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
    for (const m of block.matchAll(itemRe)) {
      const item = m[1];
      const pos = leaf(item, 'xxjs-pos-badge');
      let defHtml = item;
      const defMatch = item.match(/<div\b[^>]*class="[^"]*\bxxjs-item__def\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      if (defMatch) defHtml = defMatch[1];
      defHtml = defHtml.replace(/<span\b[^>]*class="[^"]*\bxxjs-pos-badge\b[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '');
      const text = stripHtml(defHtml);
      if (!text) continue;
      const examples = [];
      const exRe = /<span\b[^>]*class="[^"]*\bxxjs-(?:also|example)__text\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
      for (const e of item.matchAll(exRe)) { const val = stripHtml(e[1]); if (val) examples.push(val); }
      const english = readHtml(item, 'xxjs-english__text');
      definitions.push({ pos, text, ...(examples.length ? { examples } : {}), ...(english ? { english } : {}) });
    }
    if (definitions.length) readings.push({ pinyin: readingPinyin, definitions });
  }
  return mergeReadings(readings);
}
function parseGyjs(body, fallbackPinyin) {
  const groups = splitBlocks(body, 'gy-reading');
  const readings = [];
  for (const block of groups) {
    const readingPinyin = leaf(block, 'gy-reading__py') || fallbackPinyin || '';
    const defs = allLeaf(block, 'gy-sense__def', 'p').map((text) => ({ pos: '', text }));
    if (!defs.length) {
      const pRe = /<p\b[^>]*class="[^"]*\bgy-sense__def\b[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
      for (const m of block.matchAll(pRe)) { const text = stripHtml(m[1]); if (text) defs.push({ pos: '', text }); }
    }
    if (defs.length) readings.push({ pinyin: readingPinyin, definitions: defs });
  }
  return mergeReadings(readings);
}
function parseIdiom(body) {
  const rows = [];
  const lineRe = /<div\b[^>]*class="[^"]*\bidiom-entry__line\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  for (const m of body.matchAll(lineRe)) {
    const label = readHtml(m[1], 'idiom-entry__label');
    const text = readHtml(m[1], 'idiom-entry__text');
    if (label && text) rows.push({ label, text });
  }
  if (rows.length) return rows;
  const pairRe = /<span\b[^>]*class="[^"]*\bidiom-entry__label\b[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<span\b[^>]*class="[^"]*\bidiom-entry__text\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
  for (const m of body.matchAll(pairRe)) { const label = stripHtml(m[1]); const text = stripHtml(m[2]); if (label && text) rows.push({ label, text }); }
  return rows;
}
function parseSynonyms(body) {
  const near = []; const opposite = [];
  const rowRe = /<div\b[^>]*class="[^"]*\bsynonym-row\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  for (const m of body.matchAll(rowRe)) {
    const label = readHtml(m[1], 'synonym-label');
    const words = allLeaf(m[1], 'synonym-tag', 'a');
    const target = /反|ant/i.test(label + ' ' + (m[0].match(/synonym-label--(ant|syn)/i)||[''])[0]) ? opposite : near;
    for (const w of words) if (!target.includes(w)) target.push(w);
  }
  return { near, opposite };
}
function parseEnglishTrans(sectionHtml) {
  if (!sectionHtml) return '';
  const re = /<div\b[^>]*class="[^"]*\bword-trans__row\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  const texts = [];
  for (const m of String(sectionHtml).matchAll(re)) {
    const row = m[1];
    const lang = readHtml(row, 'word-trans__lang');
    if (!/^英语$/.test(lang) && !/^english$/i.test(lang)) continue;
    const text = readHtml(row, 'word-trans__text');
    if (text && !texts.includes(text)) texts.push(text);
  }
  return texts.join('; ');
}
function parseRelatedWords(html) {
  const related = [];
  const page = String(html || '');
  const zuci = section(page, 'zuci');
  if (zuci) {
    const labels = {};
    const btnRe = /<button\b[^>]*\bdata-zc-tab="([^"]+)"[^>]*>([\s\S]*?)<\/button>/gi;
    for (const m of zuci.matchAll(btnRe)) { const label = stripHtml(m[2]); if (label) labels[m[1]] = label; }
    const panelRe = /<div\b[^>]*\bdata-zc-panel="([^"]+)"[^>]*>/gi;
    const marks = Array.from(zuci.matchAll(panelRe));
    marks.forEach((m, i) => {
      const key = m[1];
      const chunk = zuci.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : zuci.length);
      const words = [];
      const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
      for (const a of chunk.matchAll(aRe)) {
        if (!/class="(?:[^"]*\s)?zc(?:\s[^"]*)?"/.test(a[1] || '')) continue;
        let w = stripHtml(a[2]);
        if (!w) { const tm = (a[1] || '').match(/title="([^"]*)"/); if (tm) w = decodeEntities(tm[1]).trim(); }
        if (w && !words.includes(w)) words.push(w);
      }
      if (words.length) related.push({ label: labels[key] || key, words });
    });
  }
  const xgzc = section(page, 'xgzc');
  if (xgzc) {
    const groupRe = /<div\b[^>]*class="[^"]*\bxgzc-group\b[^"]*"[^>]*>/gi;
    const marks = Array.from(xgzc.matchAll(groupRe));
    marks.forEach((m, i) => {
      const chunk = xgzc.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : xgzc.length);
      const label = leaf(chunk, 'xgzc-title', 'h3') || leaf(chunk, 'xgzc-title');
      const words = [];
      const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
      for (const a of chunk.matchAll(aRe)) {
        if (/\bxgzc-more\b/.test(a[1] || '')) continue;
        let w = stripHtml(a[2]);
        if (!w) { const tm = (a[1] || '').match(/title="([^"]*)"/); if (tm) w = decodeEntities(tm[1]).trim(); }
        if (w && !words.includes(w)) words.push(w);
      }
      if (label && words.length) related.push({ label, words });
    });
  }
  return related;
}
function parseZdic(html, query) {
  if (typeof html !== 'string' || !html) return null;
  const term = String(query || '').trim();
  if (!term) return null;
  const topPinyin = leaf(html, 'meta-pinyin') || readHtml(html, 'meta-pinyin');
  const zhuyin = leaf(html, 'meta-zhuyin') || readHtml(html, 'meta-zhuyin');
  const jbjs = section(html, 'jbjs');
  if (jbjs) {
    const blocks = splitBlocks(jbjs, 'jbjs-reading');
    const readings = [];
    for (const block of blocks) {
      const py = leaf(block, 'jbjs-reading__py') || topPinyin || '';
      const defs = [];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      for (const m of block.matchAll(liRe)) {
        const item = m[1]; const defMatch = item.match(/<span\b[^>]*class="[^"]*\bjbjs-item__def\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
        const text = stripHtml(defMatch ? defMatch[1] : item);
        if (text) defs.push({ pos: '', text });
      }
      if (defs.length) readings.push({ pinyin: py, definitions: defs });
    }
    const merged = mergeReadings(readings);
    if (!merged.length) return null;
    const english = parseEnglishTrans(section(html, 'trans'));
    const related = parseRelatedWords(html);
    return { source: 'zdic', kind: 'char', title: term, pinyin: merged[0].pinyin || topPinyin, zhuyin, readings: merged, url: zdicUrl(term), ...(english ? { english } : {}), ...(related.length ? { related } : {}) };
  }
  const xxjsBody = section(html, 'xxjs');
  const cyBody = section(html, 'cy');
  const gyjsBody = section(html, 'gyjs');
  const synBody = section(html, 'syn');
  if (!xxjsBody && !cyBody && !gyjsBody) return null;
  const modern = parseXxjs(xxjsBody, topPinyin);
  const idiom = parseIdiom(cyBody);
  const classical = parseGyjs(gyjsBody, topPinyin);
  const synonyms = parseSynonyms(synBody);
  if (!modern.length && !idiom.length && !classical.length) return null;
  const chips = [];
  const chipRe = /<span\b[^>]*class="[^"]*\bword-attr-chip\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
  for (const m of String(html).matchAll(chipRe)) { const t = stripHtml(m[1]); if (t && !chips.includes(t)) chips.push(t); }
  const kind = chips.includes('成语') || idiom.some((x) => x.label === '解释') ? 'idiom' : 'word';
  const english = parseEnglishTrans(section(html, 'trans'));
  const related = parseRelatedWords(html);
  return { source: 'zdic', kind, title: term, pinyin: modern[0] && modern[0].pinyin || topPinyin || classical[0] && classical[0].pinyin || '', zhuyin, readings: modern, classical: modern.length ? [] : classical, classicalExtra: modern.length ? classical : [], idiom, synonyms, kinds: chips, url: zdicUrl(term), ...(english ? { english } : {}), ...(related.length ? { related } : {}) };
}
module.exports = { zdicUrl, parseZdic, stripHtml, decodeEntities, section, splitBlocks };
