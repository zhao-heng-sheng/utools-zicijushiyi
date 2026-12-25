// 字词句释义 · 页面交互（无第三方框架；纯函数可在 Node 中直接测试）
(function (global) {
  'use strict';

  var HAN_CHAR = /\p{Script=Han}/u;
  var MAX_LENGTH = 3000;
  var SPEECH_CHUNK_LENGTH = 160;
  var SPEECH_ERROR_MESSAGE = '语音暂时不可用，请检查系统语音设置后再试。';
  var SOURCE_URLS = { zdic: 'https://www.zdic.net/', moedict: 'https://www.moedict.tw/' };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function safeUrl(raw) {
    var url = String(raw || '').trim();
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(url)) return '';
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    } catch (_) { return ''; }
    return url;
  }

  function renderInline(escapedText) {
    var codes = [];
    var s = String(escapedText == null ? '' : escapedText).replace(/\x60([^\x60\n]+)\x60/g, function (_, code) {
      var i = codes.push('<code>' + code + '</code>') - 1;
      return '\uE000INLINE' + i + '\uE001';
    });
    s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (whole, label, escapedUrl) {
      var decoded = escapedUrl.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      var url = safeUrl(decoded);
      if (!url) return whole;
      return '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    s = s.replace(/(^|[^*])\*([^\s*][^*\n]*?)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/\uE000INLINE(\d+)\uE001/g, function (_, index) { return codes[Number(index)] || ''; });
    return s;
  }

  // 把 AI 输出当不可信文本：先整体转义，再做有限的 Markdown 排版；链接只允许 http(s)。
  function renderMarkdown(source) {
    var blocks = [];
    var text = String(source == null ? '' : source).replace(/\r\n?/g, '\n').replace(/\0/g, '');
    text = text.replace(/\x60\x60\x60([^\n\x60]*)\n([\s\S]*?)\x60\x60\x60/g, function (_, lang, code) {
      var i = blocks.push('<pre><code>' + escapeHtml(code.replace(/\n$/, '')) + '</code></pre>') - 1;
      return '\uE000BLOCK' + i + '\uE001';
    });
    var lines = text.split('\n');
    var out = [];
    var paragraph = [];
    var listType = '';
    var listItems = [];
    var quoteLines = [];

    function flushParagraph() {
      if (!paragraph.length) return;
      out.push('<p>' + paragraph.map(function (line) { return renderInline(escapeHtml(line)); }).join('<br>') + '</p>');
      paragraph = [];
    }
    function flushList() {
      if (!listType || !listItems.length) { listType = ''; listItems = []; return; }
      out.push('<' + listType + '>' + listItems.map(function (item) { return '<li>' + renderInline(escapeHtml(item)) + '</li>'; }).join('') + '</' + listType + '>');
      listType = '';
      listItems = [];
    }
    function flushQuote() {
      if (!quoteLines.length) return;
      out.push('<blockquote><p>' + quoteLines.map(function (line) { return renderInline(escapeHtml(line)); }).join('<br>') + '</p></blockquote>');
      quoteLines = [];
    }
    function flushAll() { flushQuote(); flushList(); flushParagraph(); }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var codeLine = raw.match(/^\s*\uE000BLOCK(\d+)\uE001\s*$/);
      if (codeLine) {
        flushAll();
        out.push(blocks[Number(codeLine[1])] || '');
        continue;
      }
      if (!raw.trim()) { flushAll(); continue; }
      var heading = raw.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        flushAll();
        var level = heading[1].length;
        var tag = level <= 2 ? 'h2' : (level <= 4 ? 'h3' : 'h4');
        out.push('<' + tag + '>' + renderInline(escapeHtml(heading[2])) + '</' + tag + '>');
        continue;
      }
      if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(raw)) {
        flushAll();
        out.push('<hr>');
        continue;
      }
      var quote = raw.match(/^\s{0,3}>\s?(.*)$/);
      if (quote) {
        flushList();
        flushParagraph();
        quoteLines.push(quote[1]);
        continue;
      }
      var unordered = raw.match(/^\s{0,3}[-*+]\s+(.+)$/);
      var ordered = raw.match(/^\s{0,3}\d+[.)]\s+(.+)$/);
      if (unordered || ordered) {
        flushQuote();
        flushParagraph();
        var wanted = ordered ? 'ol' : 'ul';
        if (listType && listType !== wanted) flushList();
        listType = wanted;
        listItems.push((ordered || unordered)[1]);
        continue;
      }
      flushQuote();
      flushList();
      paragraph.push(raw.trim());
    }
    flushAll();
    return out.join('\n').replace(/\uE000BLOCK(\d+)\uE001/g, function (_, index) { return blocks[Number(index)] || ''; });
  }

  function readable(value) {
    if (value == null) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (typeof value === 'object') return String(value.text || value.example || value.value || '');
    return String(value);
  }

  function sourceName(entry) {
    return entry && entry.source === 'moedict' ? '萌典' : '汉典';
  }

  function entryToPlainText(entry, settings) {
    if (!entry) return '';
    var s = settings || {};
    var showSynonyms = s.showSynonyms !== false;
    var showEnglish = s.showEnglish !== false;
    var showRelated = s.showRelated !== false;
    var lines = [];
    lines.push(String(entry.title || '') + (entry.pinyin ? '　' + entry.pinyin : '') + (entry.zhuyin ? '　' + entry.zhuyin : ''));
    function pushReadings(readings, heading) {
      if (!readings || !readings.length) return;
      lines.push('', heading || '释义');
      readings.forEach(function (reading) {
        if (reading.pinyin || reading.zhuyin) lines.push('【' + [reading.pinyin, reading.zhuyin].filter(Boolean).join(' ') + '】');
        (reading.definitions || []).forEach(function (def) {
          lines.push((def.pos ? '[' + def.pos + '] ' : '') + readable(def.text));
          (def.examples || []).forEach(function (ex) { lines.push('　例：' + readable(ex)); });
          (def.quotes || []).forEach(function (q) { lines.push('　引：' + readable(q)); });
        });
      });
    }
    pushReadings(entry.readings || [], '释义');
    if (entry.idiom && entry.idiom.length) {
      lines.push('', '成语详解');
      entry.idiom.forEach(function (row) { lines.push(String(row.label || '') + '：' + readable(row.text)); });
    }
    var syn = entry.synonyms || {};
    if (showSynonyms && ((syn.near && syn.near.length) || (syn.opposite && syn.opposite.length))) {
      if (syn.near && syn.near.length) lines.push('近义词：' + syn.near.join('、'));
      if (syn.opposite && syn.opposite.length) lines.push('反义词：' + syn.opposite.join('、'));
    }
    if (showRelated && entry.related && entry.related.length) {
      lines.push('', '相关组词');
      entry.related.forEach(function (group) {
        if (group && group.words && group.words.length) lines.push(String(group.label || '') + '：' + group.words.join('、'));
      });
    }
    // 英语统一排在近反义词与相关组词之后；逐义项的英文对应也归到这里。
    var englishHints = collectEnglishHints(entry);
    if (showEnglish && (entry.english || englishHints.length)) {
      lines.push('', '英语');
      if (entry.english) lines.push(readable(entry.english));
      englishHints.forEach(function (hint) { lines.push((hint.pos ? '[' + hint.pos + '] ' : '') + hint.english); });
    }
    var classical = entry.classical && entry.classical.length ? entry.classical : entry.classicalExtra;
    if (classical && classical.length && (!entry.readings || !entry.readings.length || entry.classicalExtra)) pushReadings(classical, '古汉语释义');
    lines.push('', '来源：' + sourceName(entry) + ' ' + String(entry.url || ''));
    return lines.join('\n');
  }

  function collectEnglishHints(entry) {
    var out = [];
    var seen = {};
    function collect(readings) {
      (readings || []).forEach(function (reading) {
        (reading.definitions || []).forEach(function (def) {
          var english = readable(def && def.english).trim();
          if (!english) return;
          var key = String(def.pos || '') + '\u0000' + english;
          if (seen[key]) return;
          seen[key] = true;
          out.push({ pos: String(def.pos || ''), english: english });
        });
      });
    }
    collect(entry && entry.readings);
    collect(entry && entry.classical);
    collect(entry && entry.classicalExtra);
    return out;
  }

  function cleanSpeechText(value) {
    var cleaned = String(value == null ? '' : value).normalize('NFC')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\ufeff]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : '';
  }

  // 朗读时只保留可读文字：去掉 Markdown 标记和代码围栏，不让排版符号混进语音。
  function speechTextFromMarkdown(source) {
    var text = String(source == null ? '' : source).replace(/\r\n?/g, '\n').replace(/\0/g, '');
    text = text.replace(/\x60\x60\x60[^\n\x60]*\n([\s\S]*?)\x60\x60\x60/g, ' $1 ');
    text = text.replace(/!\[([^\]]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1').replace(/\[([^\]]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1');
    text = text.split('\n').filter(function (line) {
      return !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
    }).map(function (line) {
      return line.replace(/^\s{0,3}(#{1,6})\s+/, '').replace(/^\s{0,3}>\s?/, '')
        .replace(/^\s{0,3}[-*+]\s+/, '').replace(/^\s{0,3}\d+[.)]\s+/, '')
        .replace(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/, '');
    }).join('\n').replace(/^\s*\|\s*|\s*\|\s*$/gm, '').replace(/\s*\|\s*/g, '，');
    text = text.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2');
    text = text.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1');
    text = text.replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\*)/g, '$1$2');
    text = text.replace(/\x60([^\x60\n]+)\x60/g, '$1').replace(/\\([\\\x60*{}\[\]()#+\-.!_>])/g, '$1');
    return cleanSpeechText(text);
  }

  // 将原文栏最终注音转成与朗读文本汉字一一对应的数组；数量或字不符时不给音素提示，绝不冒位错读。
  function annotationSpeechReadings(annotation, text) {
    var tokens = annotation && Array.isArray(annotation.tokens) ? annotation.tokens : [];
    var chars = Array.from(cleanSpeechText(text));
    var expected = chars.filter(function (ch) { return HAN_CHAR.test(ch); });
    var readings = [], spoken = [];
    tokens.forEach(function (token) {
      if (!token || !token.isHan) return;
      spoken.push(String(token.text || '').normalize('NFC'));
      readings.push(String(token.pinyin || ''));
    });
    if (!expected.length || spoken.length !== expected.length) return null;
    for (var i = 0; i < expected.length; i += 1) if (spoken[i] !== expected[i]) return null;
    return readings;
  }

  // AI 回答里完整引用原文时沿用已审定的注音；对已校正的字，也覆盖单独放在引号里讨论的“齐”等写法。
  // 返回值只含与回答汉字一一对应的读音槽（未指定为 ''），与原生 SAPI 分段接口的约定一致。
  // 不给回答中其他位置的同形字擅自套音（例如“整齐”的齐不能被原文的 zhāi 带偏）。
  function reviewedSpeechReadings(text, sourceText, annotation) {
    var review = annotation && annotation.review;
    if (!review || review.source !== 'ai') return null;
    var speech = cleanSpeechText(text);
    var source = cleanSpeechText(sourceText);
    var sourceReadings = annotationSpeechReadings(annotation, source);
    if (!speech || !source || !sourceReadings) return null;
    var speechChars = Array.from(speech), sourceChars = Array.from(source);
    var readings = speechChars.filter(function (ch) { return HAN_CHAR.test(ch); }).map(function () { return ''; });
    var applied = false;
    var at = 0;
    while ((at = speech.indexOf(source, at)) !== -1) {
      var slot = Array.from(speech.slice(0, at)).filter(function (ch) { return HAN_CHAR.test(ch); }).length;
      var sourceIndex = 0;
      sourceChars.forEach(function (ch) {
        if (!HAN_CHAR.test(ch)) return;
        if (slot < readings.length) { readings[slot] = sourceReadings[sourceIndex]; applied = true; }
        slot += 1;
        sourceIndex += 1;
      });
      at += source.length;
    }
    var corrections = Array.isArray(review.corrections) ? review.corrections : [];
    var quotePairs = { '“': '”', '‘': '’', '「': '」', '『': '』', '"': '"', "'": "'" };
    var counts = {}, sourceCounts = {};
    corrections.forEach(function (item) { if (item && item.char) counts[item.char] = (counts[item.char] || 0) + 1; });
    sourceChars.forEach(function (ch) { if (HAN_CHAR.test(ch)) sourceCounts[ch] = (sourceCounts[ch] || 0) + 1; });
    corrections.forEach(function (item) {
      // 原文内同字多现时，单字引语不能判断指哪一处，只处理已经完整引述的原文。
      if (!item || !item.char || !item.to || counts[item.char] !== 1 || sourceCounts[item.char] !== 1) return;
      var token = annotation.tokens && annotation.tokens[item.index];
      if (!token || token.text !== item.char || String(token.pinyin || '') !== item.to) return;
      for (var i = 0; i < speechChars.length; i += 1) {
        if (speechChars[i] !== item.char) continue;
        if (quotePairs[speechChars[i - 1]] !== speechChars[i + 1]) continue;
        var ordinal = 0;
        for (var j = 0; j < i; j += 1) if (HAN_CHAR.test(speechChars[j])) ordinal += 1;
        if (readings[ordinal] && readings[ordinal] !== item.to) continue;
        readings[ordinal] = item.to;
        applied = true;
      }
    });
    return applied ? readings : null;
  }

  function speechLanguage(text) {
    return HAN_CHAR.test(String(text || '')) ? 'zh-CN' : 'en-US';
  }

  // 先用本机同语言语音，再考虑同一语种的其它地区口音；没有对应语音时交给引擎按 lang 选默认。
  function pickSpeechVoice(voices, lang) {
    var target = String(lang || '').trim().replace(/_/g, '-').toLowerCase();
    if (!target) return null;
    var list = (Array.isArray(voices) ? voices : []).filter(function (voice) {
      return voice && typeof voice.lang === 'string' && voice.lang.trim();
    });
    var base = target.split('-')[0];
    var local = [], remote = [];
    list.forEach(function (voice) { (voice.localService === false ? remote : local).push(voice); });
    function find(group, exact) {
      for (var i = 0; i < group.length; i += 1) {
        var code = group[i].lang.trim().replace(/_/g, '-').toLowerCase();
        if (exact ? code === target : code.split('-')[0] === base) return group[i];
      }
      return null;
    }
    return find(local, true) || find(remote, true) || find(local, false) || find(remote, false) || null;
  }

  // 把长文切成短句再入队，避免浏览器对单条长 utterance 的截断或中途静音。
  function splitSpeechText(text, maxLength) {
    var cleaned = cleanSpeechText(text);
    if (!cleaned) return [];
    var limit = Math.max(12, Math.min(240, Math.floor(Number(maxLength) || SPEECH_CHUNK_LENGTH)));
    var pieces = cleaned.match(/[^。！？!?；;.\n]+[。！？!?；;.\n]*|[。！？!?；;.\n]+/g) || [cleaned];
    var chunks = [], current = '';
    function flush() { if (current) { chunks.push(current); current = ''; } }
    pieces.forEach(function (piece) {
      var chars = Array.from(piece.trim());
      if (!chars.length) return;
      if (chars.length > limit) {
        flush();
        while (chars.length > limit) {
          var cut = limit;
          for (var i = limit; i >= Math.floor(limit * 0.55); i -= 1) {
            if (/\s/.test(chars[i])) { cut = i; break; }
          }
          var part = chars.slice(0, cut).join('').trim();
          if (part) chunks.push(part);
          chars = chars.slice(cut);
          while (chars.length && /^\s$/.test(chars[0])) chars.shift();
        }
        var rest = chars.join('').trim();
        if (rest) current = rest;
        return;
      }
      if (!current) { current = chars.join(''); return; }
      if (Array.from(current).length + 1 + chars.length <= limit) current += ' ' + chars.join('');
      else { flush(); current = chars.join(''); }
    });
    flush();
    return chunks;
  }

  var pure = { renderMarkdown: renderMarkdown, escapeHtml: escapeHtml, safeUrl: safeUrl, entryToPlainText: entryToPlainText, cleanSpeechText: cleanSpeechText, speechTextFromMarkdown: speechTextFromMarkdown, annotationSpeechReadings: annotationSpeechReadings, reviewedSpeechReadings: reviewedSpeechReadings, speechLanguage: speechLanguage, pickSpeechVoice: pickSpeechVoice, splitSpeechText: splitSpeechText };
  if (typeof module !== 'undefined' && module.exports) module.exports = pure;
  if (typeof document === 'undefined') return;


  var state = {
    ready: false, settings: { aiEnabled: true, model: '', deepThinking: false, annotateAll: false, showSynonyms: true, showEnglish: true, showRelated: true }, models: [],
    busy: false, taskId: null, seq: 0, currentResult: null, streamRaw: '', streamRaf: 0, streamDirty: false,
    toastTimer: null, glossaryToken: 0, glossaryChar: '', glossaryPinyin: '', pendingAutoText: '', stage: '', inputExpanded: false,
    taskMode: 'analyze', aiSupplement: null, speech: null, speechSeq: 0,
    followup: { panelOpen: false, messages: [], streaming: false, taskId: null, streamRaw: '', raf: 0, lastQuestion: '' }
  };
  var dom = {};
  var ICONS = {
    copy: '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect x="7" y="6.5" width="9" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M13 4.2A1.7 1.7 0 0 0 11.3 2.5H5.2A1.7 1.7 0 0 0 3.5 4.2v7.6A1.7 1.7 0 0 0 5.2 13.5" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/></svg>',
    speaker: '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M3.5 7.6h2.8L10.2 4v12l-3.9-3.6H3.5z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M13 7.2c1.5 1.6 1.5 4 0 5.6M15.5 4.9c3 2.9 3 7.3 0 10.2" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/></svg>',
    external: '<svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true"><path d="M11.5 4h4.5v4.5M15.6 4.4l-6.8 6.8M8.2 5.5H5.7c-.9 0-1.7.8-1.7 1.7v7.1c0 .9.8 1.7 1.7 1.7h7.1c.9 0 1.7-.8 1.7-1.7v-2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chevron: '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info: '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><circle cx="10" cy="10" r="7.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10 9v4.3M10 6.4v.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
  };

  function byId(id) { return document.getElementById(id); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.appendChild(document.createTextNode(String(text)));
    return node;
  }
  function makeIcon(name) {
    var holder = el('span', 'icon-inline');
    holder.style.display = 'inline-flex';
    holder.style.flex = 'none';
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = ICONS[name] || '';
    return holder;
  }

  function hasWebSpeech() {
    return !!(global.speechSynthesis && typeof global.speechSynthesis.speak === 'function' && typeof global.SpeechSynthesisUtterance === 'function');
  }
  function nativeSpeechBridge() {
    var bridge = global.zcj;
    return bridge && typeof bridge.speakText === 'function' ? bridge : null;
  }
  function canSpeak() { return hasWebSpeech() || !!nativeSpeechBridge(); }

  function applySpeechButtonState(btn, active) {
    var idle = btn.dataset.idleLabel || '朗读';
    var name = btn.dataset.speechLabel || idle;
    btn.classList.toggle('is-speaking', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.setAttribute('aria-label', active ? '停止朗读' : name);
    btn.title = active ? '再点一次停止朗读' : name;
    var label = btn.querySelector('.speech-label');
    if (label) label.textContent = active ? '停止' : idle;
  }

  function updateSpeechUi() {
    if (!dom.resultRoot) return;
    var buttons = dom.resultRoot.querySelectorAll('[data-action="speak"]');
    for (var i = 0; i < buttons.length; i += 1) {
      applySpeechButtonState(buttons[i], !!(state.speech && buttons[i].dataset.speechKind === state.speech.key));
    }
  }

  function buildSpeechButton(kind, text, idleLabel, speechLabel, variant) {
    if (!cleanSpeechText(text) || !canSpeak()) return null;
    var btn = el('button', variant === 'mode' ? 'mode-toggle speech-btn' : 'soft-btn speech-btn');
    btn.type = 'button';
    btn.dataset.action = 'speak';
    btn.dataset.speechKind = kind;
    btn.dataset.idleLabel = idleLabel;
    btn.dataset.speechLabel = speechLabel || idleLabel;
    btn.appendChild(makeIcon('speaker'));
    btn.appendChild(el('span', 'speech-label', idleLabel));
    applySpeechButtonState(btn, !!(state.speech && state.speech.key === kind));
    return btn;
  }

  function stopSpeech() {
    var active = state.speech;
    if (!active) return;
    state.speech = null;
    cancelSpeechEngine(active);
    updateSpeechUi();
  }

  function cancelSpeechEngine(active) {
    try {
      if (active && active.engine === 'native') {
        var bridge = nativeSpeechBridge();
        if (bridge && typeof bridge.stopSpeaking === 'function') bridge.stopSpeaking();
      } else if (global.speechSynthesis && typeof global.speechSynthesis.cancel === 'function') {
        global.speechSynthesis.cancel();
      }
    } catch (_) {}
  }

  function finishSpeech(token) {
    if (!state.speech || state.speech.token !== token) return;
    state.speech = null;
    updateSpeechUi();
  }

  function failSpeech(token, notify) {
    var active = state.speech;
    if (!active || active.token !== token) return;
    state.speech = null;
    cancelSpeechEngine(active);
    updateSpeechUi();
    if (notify) showToast(SPEECH_ERROR_MESSAGE);
  }

  function speechPayload(kind) {
    var result = state.currentResult;
    if (kind === 'entry') return result && result.kind === 'dictionary' && result.entry ? String(result.entry.title || result.query || '') : '';
    if (kind === 'source') return result ? String(result.query || '') : '';
    if (kind === 'answer') return result && result.kind === 'ai' ? speechTextFromMarkdown(result.answer) : '';
    if (kind === 'supplement') return state.aiSupplement && state.aiSupplement.status === 'done' ? speechTextFromMarkdown(state.aiSupplement.answer) : '';
    return '';
  }

  // 与词头 ruby 和主读音行取同一份首读音，供 Windows 原生语音按词典注音朗读词条。
  function entryPrimaryPinyin(entry) {
    var readings = (entry && entry.readings) || [];
    var first = readings[0] || {};
    return String(first.pinyin || (entry && entry.pinyin) || '');
  }

  function speechPinyin(kind) {
    var result = state.currentResult;
    if (kind !== 'entry' || !result || result.kind !== 'dictionary' || !result.entry) return '';
    return entryPrimaryPinyin(result.entry);
  }

  // 原文按页面最终显示的逐字注音朗读（包括 AI 审音校正）；AI 回答沿用已复核的原文读音提示。
  function speechReadings(kind, text) {
    var result = state.currentResult;
    if (!result) return null;
    if (kind === 'source') return annotationSpeechReadings(result.annotation, text);
    if (kind === 'answer' && result.kind === 'ai') return reviewedSpeechReadings(text, result.query, result.annotation);
    return null;
  }

  function startSpeech(kind, text, pinyin, readings) {
    var chunks = splitSpeechText(text, SPEECH_CHUNK_LENGTH);
    if (!chunks.length) return;
    if (state.speech) stopSpeech();
    var token = ++state.speechSeq;
    // Windows 上优先使用已实测可用的系统 SAPI 语音，避免依赖 uTools 内置 Chromium 的 Web Speech 实现。
    var nativeBridge = nativeSpeechBridge();
    var active = { key: kind, token: token, utterances: [], engine: nativeBridge ? 'native' : 'web' };
    state.speech = active;
    updateSpeechUi();
    var lang = speechLanguage(text);
    if (nativeBridge) {
      // 把清理后的整段文字交给 preload 的 Windows 系统语音；词典词头带整词主读音，句子带逐字对齐的读音。
      var nativeResult;
      try {
        if (Array.isArray(readings) && readings.length) nativeResult = nativeBridge.speakText(text, lang, pinyin || '', readings);
        else nativeResult = nativeBridge.speakText(text, lang, pinyin || '');
      }
      catch (_) { if (state.speech === active) failSpeech(token, true); return; }
      Promise.resolve(nativeResult).then(function (outcome) {
        if (state.speech !== active) return;
        if (outcome && outcome.ok === false) { failSpeech(token, outcome.code !== 'cancelled'); return; }
        finishSpeech(token);
      }, function () {
        if (state.speech === active) failSpeech(token, true);
      });
      return;
    }
    if (!hasWebSpeech()) { failSpeech(token, true); return; }
    var synth = global.speechSynthesis;
    var voice = null;
    try { voice = pickSpeechVoice(typeof synth.getVoices === 'function' ? synth.getVoices() : [], lang); } catch (_) {}
    try {
      // 清掉页面里可能残留的朗读队列（例如同页其他朗读控件）；旧回调会因 token 不匹配而被忽略。
      if (typeof synth.cancel === 'function') synth.cancel();
      chunks.forEach(function (chunk, index) {
        var utterance = new global.SpeechSynthesisUtterance(chunk);
        utterance.lang = lang;
        if (voice) utterance.voice = voice;
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.volume = 1;
        utterance.onerror = function (event) {
          if (state.speech !== active) return;
          var reason = event && event.error;
          failSpeech(token, reason !== 'canceled' && reason !== 'interrupted');
        };
        if (index === chunks.length - 1) {
          utterance.onend = function () { finishSpeech(token); };
        }
        active.utterances.push(utterance);
        synth.speak(utterance);
        if (state.speech !== active) throw new Error('speech-stopped');
      });
    } catch (_) {
      if (state.speech === active) failSpeech(token, true);
    }
  }

  function toggleSpeech(kind) {
    var text = cleanSpeechText(speechPayload(kind));
    if (!text) return;
    if (state.speech && state.speech.key === kind) { stopSpeech(); return; }
    if (!canSpeak()) { showToast(SPEECH_ERROR_MESSAGE); return; }
    startSpeech(kind, text, speechPinyin(kind), speechReadings(kind, text));
  }

  function initDom() {
    ['settingsBtn', 'textInput', 'clearBtn', 'charCount', 'analyzeBtn', 'resultRoot', 'settingsDialog', 'settingsForm',
      'settingsClose', 'settingAi', 'modelSelect', 'modelRow', 'deepRow', 'settingDeep', 'settingSemanticPinyin', 'settingAll', 'settingSynonyms', 'settingEnglish', 'settingRelated', 'settingsCancel',
      'glossaryDialog', 'glossaryHeading', 'glossaryClose', 'glossaryBody', 'toast', 'mascotTemplate',
      'followupBtn', 'followupBackdrop', 'followupPanel', 'followupClose', 'followupMessages', 'followupInput', 'followupCount', 'followupSend', 'followupSendLabel', 'followupContextLabel'].forEach(function (id) {
      dom[id] = byId(id);
    });
    dom.btnLabel = dom.analyzeBtn.querySelector('.btn-label');
    dom.examples = Array.prototype.slice.call(document.querySelectorAll('.example-chip'));
  }

  function showToast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = String(message || '');
    dom.toast.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { dom.toast.classList.remove('is-visible'); state.toastTimer = null; }, 2400);
  }

  function cloneMascot() {
    var tpl = dom.mascotTemplate;
    if (tpl && tpl.content) {
      var found = tpl.content.querySelector('svg');
      if (found) return found.cloneNode(true);
    }
    return el('div', 'mascot');
  }

  function renderWelcome() {
    if (!dom.resultRoot) return;
    stopSpeech();
    if (document.body) document.body.classList.remove('has-result');
    if (dom.settingsBtn) dom.settingsBtn.hidden = false;
    if (dom.followupBtn) dom.followupBtn.hidden = true;
    dom.resultRoot.innerHTML = '<section class="welcome-card">'
      + '<div class="welcome-art"></div>'
      + '<div class="welcome-copy"><span class="eyebrow">一张给中文的小书桌</span>'
      + '<h2>字词先查词典，<em>句段</em>交给 AI。</h2>'
      + '<p>贴进一个字、一个成语，或一段没读懂的话。词典里有的，直接把读音和释义摊开；词典里没有的，再让 AI 结合语境慢慢说。</p>'
      + '<div class="welcome-quick"><span><i>字</i>单字读音与多义</span><span><i>词</i>词语成语与出处</span><span><i>句</i>语境、语气与言外之意</span></div></div>'
      + '<div class="feature-grid">'
      + '<div class="feature"><span class="feature-icon" aria-hidden="true">典</span><div><h3>词典优先</h3><p>汉典领衔，萌典补充。查到了，就直接取用原释义。</p></div></div>'
      + '<div class="feature"><span class="feature-icon" aria-hidden="true">AI</span><div><h3>查不到再问 AI</h3><p>新词、专名、整句与段落，交给 AI 结合语境解释。</p></div></div>'
      + '<div class="feature"><span class="feature-icon" aria-hidden="true">音</span><div><h3>生僻字抬头有拼音</h3><p>难认的字自动注音，点一下还能翻翻它的字词小笺。</p></div></div>'
      + '</div></section>';
    var art = dom.resultRoot.querySelector('.welcome-art');
    if (art) art.appendChild(cloneMascot());
  }

  function renderFatal() {
    dom.resultRoot.innerHTML = '';
    var card = el('article', 'result-card error-card');
    card.appendChild(el('div', 'error-icon', '!'));
    var copy = el('div', 'error-copy');
    copy.appendChild(el('h2', '', '插件还没准备好'));
    copy.appendChild(el('p', '', '没有找到本地释义桥接。请从 uTools 重新打开「字词句释义」；如果仍然看到这条提示，请检查 preload 文件是否完整。'));
    card.appendChild(copy);
    dom.resultRoot.appendChild(card);
  }

  function appendRubyTitle(parent, title, pinyin) {
    var chars = Array.from(String(title || ''));
    var syllables = String(pinyin || '').trim().split(/\s+/).filter(Boolean);
    var aligned = syllables.length === chars.length;
    chars.forEach(function (ch, index) {
      if (HAN_CHAR.test(ch)) {
        var ruby = document.createElement('ruby');
        ruby.appendChild(document.createTextNode(ch));
        if (aligned && syllables[index]) {
          var rt = document.createElement('rt');
          rt.textContent = syllables[index];
          rt.setAttribute('aria-hidden', 'true');
          ruby.appendChild(rt);
        }
        parent.appendChild(ruby);
      } else {
        parent.appendChild(document.createTextNode(ch));
      }
    });
  }

  function buildSourcePanel(annotation, settings) {
    var panel = el('section', 'source-panel');
    panel.setAttribute('aria-label', '原文与拼音标注');
    var head = el('div', 'source-panel-head');
    var labelWrap = el('div', 'source-panel-label');
    var hasHan = !!(annotation && annotation.hanCount > 0);
    labelWrap.appendChild(el('span', 'source-kicker', hasHan ? '原文 · 轻声读一读' : '原文'));
    labelWrap.appendChild(el('span', 'source-hint', hasHan ? '点击任意汉字，翻翻小笺' : '这段文字里没有汉字，直接看下面的解读'));
    head.appendChild(labelWrap);
    var tools = el('div', 'source-tools');
    var review = annotation && annotation.review;
    if (review && review.status !== 'skipped') {
      var reviewedByAi = review.source === 'ai';
      var corrected = reviewedByAi && review.status === 'applied' && review.changed > 0;
      var badge = el('span', 'review-badge ' + (reviewedByAi ? 'is-ai' : 'is-local'), corrected ? 'AI 审音 · 校正 ' + review.changed + ' 处' : (reviewedByAi ? 'AI 审音 · 已复核' : '本地注音'));
      badge.title = corrected ? 'AI 按整句语境复核多音字，已校正 ' + review.changed + ' 处读音' : (reviewedByAi ? 'AI 已按整句语境复核多音字，本地读音无需调整' : 'AI 审音未采用新读音，已保留本地注音');
      tools.appendChild(badge);
    }
    var rareChars = (annotation && annotation.rareChars) || [];
    if (rareChars.length) tools.appendChild(el('span', 'rare-summary', '生僻字 ' + rareChars.length + ' 个'));
    var speakSource = buildSpeechButton('source', speechPayload('source'), '朗读原文', '朗读原文', 'mode');
    if (speakSource) tools.appendChild(speakSource);
    if (hasHan) {
      var toggle = el('button', 'mode-toggle', '全文注音');
      toggle.type = 'button';
      toggle.dataset.action = 'toggle-annotations';
      toggle.setAttribute('aria-pressed', settings.annotateAll ? 'true' : 'false');
      toggle.title = '打开后每个汉字上方都有拼音；关闭后只为生僻字注音';
      tools.appendChild(toggle);
    }
    head.appendChild(tools);
    panel.appendChild(head);

    var text = el('div', 'annotated-text');
    text.lang = 'zh-CN';
    var tokens = (annotation && annotation.tokens) || [];
    tokens.forEach(function (token) {
      var ch = String(token.text || '');
      if (!token.isHan) {
        text.appendChild(document.createTextNode(ch));
        return;
      }
      var showRuby = (token.rare || settings.annotateAll) && !!token.pinyin;
      if (showRuby) {
        var ruby = document.createElement('ruby');
        ruby.className = 'glyph ' + (token.rare ? 'is-rare' : 'is-common');
        // 给音节较长的拼音留出横向空间，避免全文注音时相邻声调挤在一起。
        var latin = String(token.pinyin || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, '');
        var room = Math.max(0, latin.length * 0.32 + 0.24 - 1);
        if (room > 0) ruby.style.setProperty('--py-room', room.toFixed(3) + 'em');
        ruby.tabIndex = 0;
        ruby.setAttribute('role', 'button');
        ruby.dataset.glyph = ch;
        ruby.setAttribute('title', '查阅「' + ch + '」');
        ruby.setAttribute('aria-label', ch + '，' + token.pinyin + '。点击查阅释义');
        ruby.appendChild(document.createTextNode(ch));
        var rt = document.createElement('rt');
        rt.textContent = token.pinyin;
        rt.setAttribute('aria-hidden', 'true');
        ruby.appendChild(rt);
        text.appendChild(ruby);
      } else {
        var span = el('span', 'glyph plain' + (token.rare ? ' is-rare unknown' : ''), ch);
        span.tabIndex = 0;
        span.setAttribute('role', 'button');
        span.dataset.glyph = ch;
        span.setAttribute('title', '查阅「' + ch + '」');
        span.setAttribute('aria-label', ch + '。点击查阅释义');
        text.appendChild(span);
      }
    });
    panel.appendChild(text);
    return panel;
  }

  // 词典主卡首屏的读音已在词头和读音行展示，释义区不再重复第一组；后续多读音仍需标出。
  function appendReadings(container, readings, heading, extraClass, showEnglish, skipFirstReadingLine) {
    if (!readings || !readings.length) return;
    var block = el('section', 'entry-block');
    if (heading) block.appendChild(el('h3', 'section-caption ' + (extraClass || ''), heading));
    readings.forEach(function (reading, index) {
      var rb = el('div', 'reading-block');
      if (!(skipFirstReadingLine && index === 0) && (reading.pinyin || reading.zhuyin)) {
        var line = el('div', 'reading-line');
        if (reading.pinyin) line.appendChild(el('span', 'reading-pinyin', reading.pinyin));
        if (reading.zhuyin) line.appendChild(el('span', 'reading-zhuyin', reading.zhuyin));
        rb.appendChild(line);
      }
      var list = el('ol', 'def-list');
      (reading.definitions || []).forEach(function (def) {
        var li = el('li', 'def-item');
        var main = el('div', 'def-main');
        if (def.pos) main.appendChild(el('span', 'pos-badge', def.pos));
        main.appendChild(el('p', 'def-text', readable(def.text)));
        li.appendChild(main);
        (def.examples || []).forEach(function (example) {
          var row = el('div', 'example-block');
          row.appendChild(el('span', 'example-label', '例'));
          row.appendChild(el('span', 'example-text', readable(example)));
          li.appendChild(row);
        });
        (def.quotes || []).forEach(function (quote) {
          li.appendChild(el('blockquote', 'classic-quote', readable(quote)));
        });
        list.appendChild(li);
      });
      rb.appendChild(list);
      block.appendChild(rb);
    });
    container.appendChild(block);
  }

  function buildDictionaryContent(entry, isSecondary) {
    var container = el('div', 'entry-sections');
    var modern = entry.readings || [];
    var settings = state.settings || {};
    var showSynonyms = settings.showSynonyms !== false;
    var showEnglish = settings.showEnglish !== false;
    var showRelated = settings.showRelated !== false;
    function buildLookupTag(className, word) {
      var label = readable(word).trim();
      if (!label) return null;
      var tag = el('button', className, label);
      tag.type = 'button';
      tag.dataset.action = 'lookup-word';
      tag.dataset.word = label;
      tag.title = '查询「' + label + '」的释义';
      tag.setAttribute('aria-label', tag.title);
      return tag;
    }
    var caption = entry.kind === 'char' ? '字义与读音' : '词语释义';
    var captionClass = '';
    if (entry.source === 'moedict') { caption = entry.kind === 'char' ? '萌典字义' : '萌典释义'; captionClass = 'caption-moe'; }
    appendReadings(container, modern, modern.length ? caption : '', captionClass, showEnglish, !isSecondary);

    if (entry.idiom && entry.idiom.length) {
      var idiomBlock = el('section', 'entry-block');
      idiomBlock.appendChild(el('h3', 'section-caption caption-idiom', '成语详解'));
      var list = el('dl', 'idiom-list');
      entry.idiom.forEach(function (row) {
        var line = el('div', 'idiom-row' + (row.label === '解释' ? ' is-explain' : ''));
        line.appendChild(el('dt', '', row.label || ''));
        line.appendChild(el('dd', '', readable(row.text)));
        list.appendChild(line);
      });
      idiomBlock.appendChild(list);
      container.appendChild(idiomBlock);
    }

    var syn = entry.synonyms || {};
    if (showSynonyms && ((syn.near && syn.near.length) || (syn.opposite && syn.opposite.length))) {
      var box = el('div', 'synonyms');
      function addSynRow(label, words, isOpposite) {
        if (!words || !words.length) return;
        var row = el('div', 'synonym-row' + (isOpposite ? ' opposite' : ''));
        row.appendChild(el('span', 'synonym-label', label));
        var tags = el('div', 'synonym-tags');
        words.forEach(function (word) {
          var tag = buildLookupTag('synonym-tag', word);
          if (tag) tags.appendChild(tag);
        });
        row.appendChild(tags);
        box.appendChild(row);
      }
      addSynRow('近义词', syn.near, false);
      addSynRow('反义词', syn.opposite, true);
      container.appendChild(box);
    }

    if (showRelated && entry.related && entry.related.length) {
      var relBlock = el('section', 'entry-block block-related');
      relBlock.appendChild(el('h3', 'section-caption caption-related', '相关组词'));
      var groups = el('div', 'related-groups');
      entry.related.forEach(function (group) {
        if (!group || !group.words || !group.words.length) return;
        var row = el('div', 'related-group');
        row.appendChild(el('span', 'related-label', readable(group.label)));
        var tags = el('div', 'related-tags');
        group.words.forEach(function (word) {
          var tag = buildLookupTag('related-tag', word);
          if (tag) tags.appendChild(tag);
        });
        row.appendChild(tags);
        groups.appendChild(row);
      });
      if (groups.childNodes.length) { relBlock.appendChild(groups); container.appendChild(relBlock); }
    }

    var englishHints = collectEnglishHints(entry);
    if (showEnglish && (entry.english || englishHints.length)) {
      var engBlock = el('section', 'entry-block block-english');
      engBlock.appendChild(el('h3', 'section-caption caption-english', '英语'));
      if (entry.english) engBlock.appendChild(el('p', 'english-trans', readable(entry.english)));
      if (englishHints.length) {
        var senseList = el('ul', 'english-senses');
        englishHints.forEach(function (hint) {
          var sense = el('li', 'english-sense');
          if (hint.pos) sense.appendChild(el('span', 'pos-badge', hint.pos));
          sense.appendChild(el('span', 'english-sense-text', hint.english));
          senseList.appendChild(sense);
        });
        engBlock.appendChild(senseList);
      }
      container.appendChild(engBlock);
    }

    var classicalMain = !modern.length ? (entry.classical || []) : [];
    var classicalExtra = modern.length ? (entry.classicalExtra && entry.classicalExtra.length ? entry.classicalExtra : (entry.classical || [])) : [];
    appendReadings(container, classicalMain, classicalMain.length ? '古汉语释义' : '', 'caption-classical', showEnglish);
    if (classicalExtra.length) {
      var details = document.createElement('details');
      details.className = 'classical-extra';
      details.appendChild(el('summary', '', '古汉语释义'));
      var body = el('div', 'classical-extra-body');
      appendReadings(body, classicalExtra, '古汉语释义', 'caption-classical', showEnglish);
      details.appendChild(body);
      container.appendChild(details);
    }
    if (!container.childNodes.length) {
      var empty = el('section', 'entry-block');
      empty.appendChild(el('p', 'def-text', '这部词典暂时没有给出更多义项。'));
      container.appendChild(empty);
    }
    return container;
  }

  function buildCopyButton(action, label) {
    var btn = el('button', 'soft-btn');
    btn.type = 'button';
    btn.dataset.action = action;
    btn.setAttribute('aria-label', label);
    btn.appendChild(makeIcon('copy'));
    btn.appendChild(document.createTextNode(label));
    return btn;
  }

  function buildOpenSourceButton(label, url) {
    var btn = el('button', 'source-link');
    btn.type = 'button';
    btn.dataset.openUrl = url;
    btn.appendChild(document.createTextNode(label));
    btn.appendChild(makeIcon('external'));
    return btn;
  }

  function buildSecondary(entry) {
    var details = document.createElement('details');
    details.className = 'other-dict';
    var summary = document.createElement('summary');
    var icon = el('span', 'other-dict-icon', entry.source === 'moedict' ? '萌' : '典');
    icon.setAttribute('aria-hidden', 'true');
    summary.appendChild(icon);
    var label = el('span', 'other-dict-label');
    label.appendChild(el('strong', '', sourceName(entry) + '也有收录'));
    label.appendChild(el('small', '', '展开，看看另一部词典怎么说'));
    summary.appendChild(label);
    var chevron = el('span', 'other-dict-chevron');
    chevron.style.display = 'inline-flex';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.innerHTML = ICONS.chevron;
    summary.appendChild(chevron);
    details.appendChild(summary);
    var body = el('div', 'other-dict-body');
    var meta = el('div', 'other-dict-meta');
    var metaText = '来源：' + sourceName(entry);
    if (entry.originalTitle && entry.originalTitle !== entry.title) metaText += ' · 繁体原词「' + entry.originalTitle + '」';
    meta.appendChild(el('span', '', metaText));
    meta.appendChild(buildOpenSourceButton('打开' + sourceName(entry) + '原页', entry.url));
    body.appendChild(meta);
    body.appendChild(buildDictionaryContent(entry, true));
    details.appendChild(body);
    return details;
  }

  function renderDictionaryCard(result) {
    var entry = result.entry;
    var card = el('article', 'result-card entry-card');
    card.dataset.resultKind = 'dictionary';
    var head = el('header', 'entry-head');
    var main = el('div', 'entry-head-main');
    var meta = el('div', 'entry-meta');
    meta.appendChild(el('span', 'source-badge source-' + (entry.source === 'moedict' ? 'moedict' : 'zdic'), sourceName(entry) + ' · 词典'));
    meta.appendChild(el('span', '', '公共词典收录'));
    if (entry.originalTitle && entry.originalTitle !== entry.title) {
      meta.appendChild(el('span', 'meta-dot', '·'));
      meta.appendChild(el('span', '', '原词 ' + entry.originalTitle));
    }
    main.appendChild(meta);
    var readings = entry.readings || [];
    var first = readings[0] || {};
    var primaryPinyin = entryPrimaryPinyin(entry);
    var primaryZhuyin = first.zhuyin || entry.zhuyin || '';
    var headword = el('h2', 'headword');
    headword.lang = 'zh-CN';
    appendRubyTitle(headword, entry.title || result.query, primaryPinyin);
    main.appendChild(headword);
    var pinyinRow = el('div', 'entry-pinyin-row');
    if (primaryPinyin) pinyinRow.appendChild(el('span', 'primary-pinyin', primaryPinyin));
    if (primaryZhuyin) pinyinRow.appendChild(el('span', 'zhuyin', primaryZhuyin));
    if (readings.length > 1) pinyinRow.appendChild(el('span', 'reading-count', '共 ' + readings.length + ' 个读音'));
    if (!primaryPinyin && !primaryZhuyin) pinyinRow.appendChild(el('span', 'zhuyin', '这部词典未给出注音'));
    main.appendChild(pinyinRow);
    head.appendChild(main);
    var actions = el('div', 'entry-actions');
    var entryText = String((entry && entry.title) || result.query || '');
    var speakEntry = buildSpeechButton('entry', entryText, '发音', entryText ? '朗读「' + entryText + '」' : '朗读词条发音');
    if (speakEntry) actions.appendChild(speakEntry);
    actions.appendChild(buildCopyButton('copy-entry', '复制释义'));
    head.appendChild(actions);
    card.appendChild(head);

    if (result.notice) {
      var notice = el('div', 'inline-notice neutral');
      notice.appendChild(el('span', 'notice-icon', '✦'));
      notice.appendChild(el('span', '', result.notice));
      card.appendChild(notice);
    }
    card.appendChild(buildDictionaryContent(entry));
    if (result.secondary) card.appendChild(buildSecondary(result.secondary));

    var footer = el('div', 'entry-source-foot');
    footer.appendChild(el('span', '', '释义来自' + sourceName(entry) + ' · 公共词典已查得'));
    footer.appendChild(buildOpenSourceButton('查看' + sourceName(entry) + '原页', entry.url));
    card.appendChild(footer);
    card.appendChild(buildDictionaryAiEntry());
    return card;
  }

  function buildDictionaryAiEntry() {
    var box = el('section', 'dictionary-ai-entry');
    box.setAttribute('aria-label', 'AI 补充释义');
    var copy = el('div', 'dictionary-ai-copy');
    var mark = el('span', 'dictionary-ai-mark', '✦');
    mark.setAttribute('aria-hidden', 'true');
    copy.appendChild(mark);
    var words = el('div', 'dictionary-ai-words');
    words.appendChild(el('strong', '', '还想多懂一点？'));
    words.appendChild(el('small', '', '请 AI 再释义一次，补充用法、语境和例子；答案仅供参考。'));
    copy.appendChild(words);
    box.appendChild(copy);
    var busy = state.busy && state.taskMode === 'supplement';
    var btn = el('button', 'primary-btn dictionary-ai-btn', busy ? 'AI 释义中…' : (state.aiSupplement && state.aiSupplement.status === 'done' ? '重新请 AI 释义' : (state.aiSupplement && state.aiSupplement.status === 'error' ? '再请 AI 释义' : '让 AI 补充释义')));
    btn.type = 'button';
    btn.dataset.action = 'explain-with-ai';
    btn.disabled = busy || !state.ready;
    box.appendChild(btn);
    return box;
  }


  function renderAiCard(result) {
    var isLexical = result.mode === 'lexical';
    var card = el('article', 'result-card ai-card' + (isLexical ? ' ai-lexical-card' : ''));
    card.dataset.resultKind = 'ai';
    var head = el('header', 'ai-head');
    var identity = el('div', 'ai-identity');
    var avatar = el('div', 'ai-avatar', '✦');
    avatar.setAttribute('aria-hidden', 'true');
    identity.appendChild(avatar);
    var heading = el('div', 'ai-heading');
    var meta = el('div', 'entry-meta');
    meta.appendChild(el('span', 'source-badge source-ai', isLexical ? 'AI · 释义' : 'AI · 解读'));
    meta.appendChild(el('span', '', 'uTools 内置 AI'));
    heading.appendChild(meta);
    var title = isLexical ? 'AI 释义 · ' + result.query : (result.mode === 'passage' ? '段落解读' : (result.mode === 'sentence' ? '整句解读' : '文本解读'));
    heading.appendChild(el('h2', 'ai-title', title));
    identity.appendChild(heading);
    head.appendChild(identity);
    var actions = el('div', 'entry-actions');
    var speakAnswer = buildSpeechButton('answer', speechTextFromMarkdown(result.answer), '朗读', '朗读 AI 回答');
    if (speakAnswer) actions.appendChild(speakAnswer);
    actions.appendChild(buildCopyButton('copy-ai', '复制回答'));
    head.appendChild(actions);
    card.appendChild(head);

    if (isLexical) {
      var msg = result.fallbackReason === 'unavailable'
        ? '公共词典暂时没连上，这次先请 AI 来解释。'
        : '汉典与萌典暂未收录，这次请 AI 来试着解释；遇到新词、专名或方言，记得结合语境判断。';
      var notice = el('div', 'inline-notice neutral');
      notice.appendChild(el('span', 'notice-icon', '✦'));
      notice.appendChild(el('span', '', msg));
      card.appendChild(notice);
    }
    if (result.annotation) card.appendChild(buildSourcePanel(result.annotation, state.settings));

    var answer = el('section', 'ai-answer');
    var answerHead = el('div', 'answer-heading');
    answerHead.appendChild(el('span', 'answer-kicker', isLexical ? 'AI 释义正文' : 'AI 解读正文'));
    if (result.model) answerHead.appendChild(el('span', 'answer-model', '模型 · ' + result.model));
    answer.appendChild(answerHead);
    var body = el('div', 'markdown-body');
    body.innerHTML = renderMarkdown(result.answer);
    answer.appendChild(body);
    card.appendChild(answer);

    var footer = el('div', 'ai-footer');
    footer.appendChild(makeIcon('info'));
    footer.appendChild(document.createTextNode('答案由 AI 结合语境生成，仅供参考；本插件不保存查询内容。'));
    card.appendChild(footer);
    return card;
  }

  function renderSupplementCard() {
    var sup = state.aiSupplement;
    if (!sup) return null;
    if (state.speech && state.speech.key === 'supplement') stopSpeech();
    var card;
    if (sup.status === 'error') {
      card = el('article', 'result-card error-card ai-supplement-card');
      card.id = 'supplementCard';
      card.dataset.resultKind = 'ai-supplement-error';
      var main = el('div', 'error-main');
      main.appendChild(el('div', 'error-icon', '!'));
      var errorCopy = el('div', 'error-copy');
      var errorMeta = el('div', 'entry-meta');
      errorMeta.appendChild(el('span', 'source-badge source-error', 'AI 补充未完成'));
      errorMeta.appendChild(el('span', '', '词典释义仍可查看'));
      errorCopy.appendChild(errorMeta);
      errorCopy.appendChild(el('h2', '', 'AI 没能补充释义'));
      errorCopy.appendChild(el('p', '', sup.message || 'AI 这次没能补充释义，可以再试一次。'));
      if (sup.detail) {
        var details = document.createElement('details');
        details.className = 'error-detail';
        details.appendChild(el('summary', '', '看看问题线索'));
        details.appendChild(el('code', '', String(sup.detail)));
        errorCopy.appendChild(details);
      }
      var errorActions = el('div', 'state-actions');
      var retry = el('button', 'primary-btn', '再请 AI 试一次');
      retry.type = 'button';
      retry.dataset.action = 'explain-with-ai';
      errorActions.appendChild(retry);
      var open = el('button', 'secondary-btn', '检查 AI 设置');
      open.type = 'button';
      open.dataset.action = 'open-settings';
      errorActions.appendChild(open);
      errorCopy.appendChild(errorActions);
      main.appendChild(errorCopy);
      card.appendChild(main);
    } else {
      var done = sup.status === 'done';
      card = el('article', 'result-card ai-card ai-supplement-card');
      card.id = 'supplementCard';
      card.dataset.resultKind = 'ai-supplement';
      card.dataset.state = sup.status;
      var head = el('header', 'ai-head');
      var identity = el('div', 'ai-identity');
      var avatar = el('div', 'ai-avatar', '✦');
      avatar.setAttribute('aria-hidden', 'true');
      identity.appendChild(avatar);
      var heading = el('div', 'ai-heading');
      var meta = el('div', 'entry-meta');
      meta.appendChild(el('span', 'source-badge source-ai', 'AI · 补充释义'));
      meta.appendChild(el('span', '', 'uTools 内置 AI'));
      heading.appendChild(meta);
      heading.appendChild(el('h2', 'ai-title', 'AI 释义 · ' + sup.query));
      identity.appendChild(heading);
      head.appendChild(identity);
      var actions = el('div', 'entry-actions');
      if (done) {
        var speakSupplement = buildSpeechButton('supplement', speechTextFromMarkdown(sup.answer), '朗读', '朗读 AI 补充释义');
        if (speakSupplement) actions.appendChild(speakSupplement);
        actions.appendChild(buildCopyButton('copy-supplement-ai', '复制回答'));
      }
      else {
        var stop = el('button', 'soft-btn', '停止');
        stop.type = 'button';
        stop.dataset.action = 'cancel';
        actions.appendChild(stop);
      }
      head.appendChild(actions);
      card.appendChild(head);
      var notice = el('div', 'inline-notice neutral');
      notice.appendChild(el('span', 'notice-icon', '✦'));
      notice.appendChild(el('span', '', '公共词典已收录。下面是 AI 的补充讲解，帮你进一步理解用法与语境，仅供参考。'));
      card.appendChild(notice);
      var answer = el('section', 'ai-answer');
      var answerHead = el('div', 'answer-heading');
      answerHead.appendChild(el('span', 'answer-kicker', 'AI 补充正文'));
      if (done && sup.model) answerHead.appendChild(el('span', 'answer-model', '模型 · ' + sup.model));
      answer.appendChild(answerHead);
      var body = el('div', 'markdown-body');
      body.id = 'supplementAiBody';
      if (done) body.innerHTML = renderMarkdown(sup.answer);
      else if (state.streamRaw) body.innerHTML = renderMarkdown(state.streamRaw) + '<span class="stream-cursor" aria-hidden="true"></span>';
      else body.innerHTML = '<span class="stream-placeholder"><span class="stream-spinner" aria-hidden="true"></span>正在请 AI 组织语言，稍等片刻…</span>';
      answer.appendChild(body);
      card.appendChild(answer);
      var footer = el('div', 'ai-footer');
      footer.appendChild(makeIcon('info'));
      footer.appendChild(document.createTextNode('补充释义由 AI 结合语境生成，仅供参考；本插件不保存查询内容。'));
      card.appendChild(footer);
    }
    var old = dom.resultRoot.querySelector('#supplementCard');
    if (old && old.parentNode) old.parentNode.replaceChild(card, old);
    else dom.resultRoot.appendChild(card);
    return card;
  }

  function renderNeedsAi(result) {
    var card = el('article', 'result-card needs-card has-annotation');
    card.dataset.resultKind = 'needs-ai';
    var main = el('div', 'needs-main');
    var art = el('div', 'needs-art');
    art.appendChild(cloneMascot());
    main.appendChild(art);
    var copy = el('div', 'needs-copy');
    var meta = el('div', 'entry-meta');
    meta.appendChild(el('span', 'source-badge source-ai', 'AI 兜底未开启'));
    copy.appendChild(meta);
    var heading = '这道题，还差 AI 帮个忙';
    var text = '';
    var query = result.query || '';
    if (result.fallbackReason === 'unavailable') {
      heading = '词典这次没连上，AI 也还在休息';
      text = '公共词典这次暂时无法查证「' + query + '」。你可以稍后再试，或者先开启 AI 兜底，让它结合字形、用法和常见语境试着解释。';
    } else if (result.fallbackReason === 'miss') {
      heading = '词典里没翻到，问问 AI 吧';
      text = '汉典和萌典暂时都没有收录「' + query + '」。开启 AI 兜底后，可以让它结合字形、常见用法和语境来解读。';
    } else if (result.fallbackReason === 'passage') {
      heading = '整句与段落，交给 AI 来读更合适';
      text = '字词会优先查公共词典；整句和段落需要结合上下文，由 AI 解读更自然。开启后，可以同时看到生僻字拼音和整段意思。';
    } else {
      text = '当前没有启用 AI 兜底，所以这道题暂时还没法继续解读。开启后就能接着读。';
    }
    copy.appendChild(el('h2', '', heading));
    copy.appendChild(el('p', '', text));
    var actions = el('div', 'state-actions');
    var enable = el('button', 'primary-btn', '开启 AI 并解读');
    enable.type = 'button';
    enable.dataset.action = 'enable-ai-retry';
    actions.appendChild(enable);
    var settingsBtn = el('button', 'secondary-btn', '看看设置');
    settingsBtn.type = 'button';
    settingsBtn.dataset.action = 'open-settings';
    actions.appendChild(settingsBtn);
    copy.appendChild(actions);
    main.appendChild(copy);
    card.appendChild(main);
    if (result.annotation) card.appendChild(buildSourcePanel(result.annotation, state.settings));
    return card;
  }

  function renderErrorCard(result) {
    var card = el('article', 'result-card error-card has-annotation');
    card.dataset.resultKind = 'ai-error';
    var main = el('div', 'error-main');
    main.appendChild(el('div', 'error-icon', '!'));
    var copy = el('div', 'error-copy');
    var meta = el('div', 'entry-meta');
    meta.appendChild(el('span', 'source-badge source-error', '未能解读'));
    copy.appendChild(meta);
    var heading = result.fallbackReason === 'unavailable' ? '暂时没能查到释义'
      : (result.fallbackReason === 'miss' ? '词典未收录，AI 这次也没能作答' : 'AI 这次没能完成解读');
    copy.appendChild(el('h2', '', heading));
    copy.appendChild(el('p', '', result.message || '读解时遇到了一点问题，可以再试一次。'));
    if (result.detail) {
      var details = document.createElement('details');
      details.className = 'error-detail';
      details.appendChild(el('summary', '', '看看问题线索'));
      details.appendChild(el('code', '', String(result.detail)));
      copy.appendChild(details);
    }
    var actions = el('div', 'state-actions');
    var retry = el('button', 'primary-btn', '再试一次');
    retry.type = 'button';
    retry.dataset.action = 'retry';
    actions.appendChild(retry);
    var openSettings = el('button', 'secondary-btn', '检查 AI 设置');
    openSettings.type = 'button';
    openSettings.dataset.action = 'open-settings';
    actions.appendChild(openSettings);
    copy.appendChild(actions);
    main.appendChild(copy);
    card.appendChild(main);
    if (result.annotation) card.appendChild(buildSourcePanel(result.annotation, state.settings));
    return card;
  }

  function renderLoading(label, stage) {
    cancelStreamingFrame();
    stopSpeech();
    dom.resultRoot.innerHTML = '';
    var card = el('article', 'state-card loading-card');
    card.dataset.stage = stage || 'dictionary';
    var art = el('div', 'loading-art');
    art.appendChild(cloneMascot());
    card.appendChild(art);
    card.appendChild(el('p', 'loading-title', label || '正在翻开词典…'));
    card.appendChild(el('p', 'loading-sub', stage === 'ai' ? '正在组织语言，回答会一点点写出来。' : '先翻汉典和萌典，查到就直接呈上释义；没收录的再交给 AI。'));
    var dots = el('div', 'thinking-dots');
    dots.setAttribute('aria-hidden', 'true');
    dots.appendChild(el('i')); dots.appendChild(el('i')); dots.appendChild(el('i'));
    card.appendChild(dots);
    var actions = el('div', 'state-actions');
    var cancel = el('button', 'secondary-btn', '先不查了');
    cancel.type = 'button';
    cancel.dataset.action = 'cancel';
    actions.appendChild(cancel);
    card.appendChild(actions);
    dom.resultRoot.appendChild(card);
  }

  function renderStreamingShell(label) {
    cancelStreamingFrame();
    stopSpeech();
    dom.resultRoot.innerHTML = '';
    var card = el('article', 'result-card ai-card');
    card.id = 'streamingCard';
    card.dataset.resultKind = 'ai-streaming';
    var head = el('header', 'ai-head');
    var identity = el('div', 'ai-identity');
    var avatar = el('div', 'ai-avatar', '✦');
    avatar.setAttribute('aria-hidden', 'true');
    identity.appendChild(avatar);
    var heading = el('div', 'ai-heading');
    var meta = el('div', 'entry-meta');
    meta.appendChild(el('span', 'source-badge source-ai', 'AI · 正在解读'));
    heading.appendChild(meta);
    heading.appendChild(el('h2', 'ai-title', label || '正在为你解读…'));
    identity.appendChild(heading);
    head.appendChild(identity);
    var actions = el('div', 'entry-actions');
    var stop = el('button', 'soft-btn', '停止');
    stop.type = 'button';
    stop.dataset.action = 'cancel';
    actions.appendChild(stop);
    head.appendChild(actions);
    card.appendChild(head);
    var answer = el('section', 'ai-answer');
    answer.appendChild(el('div', 'answer-heading')).appendChild(el('span', 'answer-kicker', 'AI 正在落笔'));
    var body = el('div', 'markdown-body');
    body.innerHTML = '<span class="stream-placeholder"><span class="stream-spinner" aria-hidden="true"></span>正在组织语言，稍等片刻…</span>';
    answer.appendChild(body);
    card.appendChild(answer);
    dom.resultRoot.appendChild(card);
  }

  function updateStreamingView() {
    var supplement = state.taskMode === 'supplement';
    var body = dom.resultRoot.querySelector(supplement ? '#supplementAiBody' : '#streamingCard .markdown-body');
    if (!body) return;
    var placeholder = (supplement ? '正在请 AI 组织语言，稍等片刻…' : '正在组织语言，稍等片刻…');
    if (!state.streamRaw) {
      body.innerHTML = '<span class="stream-placeholder"><span class="stream-spinner" aria-hidden="true"></span>' + placeholder + '</span>';
      return;
    }
    body.innerHTML = renderMarkdown(state.streamRaw) + '<span class="stream-cursor" aria-hidden="true"></span>';
  }

  function scheduleStreamingUpdate() {
    state.streamDirty = true;
    if (state.streamRaf) return;
    if (typeof global.requestAnimationFrame !== 'function') { state.streamDirty = false; updateStreamingView(); return; }
    state.streamRaf = global.requestAnimationFrame(function () {
      state.streamRaf = 0;
      if (!state.streamDirty) return;
      state.streamDirty = false;
      updateStreamingView();
    });
  }

  function cancelStreamingFrame() {
    state.streamDirty = false;
    if (state.streamRaf && typeof global.cancelAnimationFrame === 'function') {
      global.cancelAnimationFrame(state.streamRaf);
      state.streamRaf = 0;
    }
  }

  function renderResult(result) {
    if (!result) return;
    cancelStreamingFrame();
    stopSpeech();
    dom.resultRoot.innerHTML = '';
    var card = null;
    if (result.kind === 'dictionary') card = renderDictionaryCard(result);
    else if (result.kind === 'ai') card = renderAiCard(result);
    else if (result.kind === 'needs-ai') card = renderNeedsAi(result);
    else if (result.kind === 'ai-error') card = renderErrorCard(result);
    if (card) dom.resultRoot.appendChild(card);
    if (result.kind === 'dictionary' && state.aiSupplement && state.aiSupplement.query === result.query) renderSupplementCard();
    syncFollowupUi();
  }

  function handleEvent(event) {
    if (!event) return;
    if (state.followup.streaming && event.taskId === state.followup.taskId) { handleFollowupEvent(event); return; }
    if (!state.busy || event.taskId !== state.taskId) return;
    if (event.type === 'status') {
      state.stage = event.stage || '';
      if (state.taskMode === 'supplement') {
        if (event.stage === 'ai' && !dom.resultRoot.querySelector('#supplementCard')) renderSupplementCard();
        return;
      }
      if (event.stage === 'ai') {
        if (!dom.resultRoot.querySelector('#streamingCard')) renderStreamingShell(event.label || '正在请 AI 解读…');
        else {
          var title = dom.resultRoot.querySelector('#streamingCard .ai-title');
          if (title) title.textContent = event.label || title.textContent;
        }
      } else {
        renderLoading(event.label || '正在翻开词典…', 'dictionary');
      }
    } else if (event.type === 'delta') {
      if (state.taskMode === 'supplement') {
        if (!dom.resultRoot.querySelector('#supplementCard')) renderSupplementCard();
        if (state.aiSupplement && state.aiSupplement.status === 'loading') state.aiSupplement.status = 'streaming';
        state.streamRaw += String(event.delta || '');
        scheduleStreamingUpdate();
        return;
      }
      if (!dom.resultRoot.querySelector('#streamingCard')) renderStreamingShell('正在为你解读…');
      state.streamRaw += String(event.delta || '');
      scheduleStreamingUpdate();
    }
  }


  function updateInputUi() {
    if (!dom.textInput) return;
    var value = dom.textInput.value || '';
    var count = Array.from(value).length;
    dom.charCount.textContent = count + ' / ' + MAX_LENGTH;
    dom.clearBtn.hidden = !value;
    var compact = !!(document.body && document.body.classList.contains('has-result'));
    // 结果态只保留单行高度；用户开始改写后才展开。不能在 focus/blur 里升降高度：
    // 失焦瞬间输入区收缩会让下方正文上移，鼠标按下与抬起落在不同元素上，点 ruby 就会点空。
    var collapsed = compact && !state.inputExpanded;
    if (collapsed) {
      dom.textInput.style.height = '42px';
      dom.textInput.style.overflowY = 'hidden';
    } else {
      dom.textInput.style.height = 'auto';
      var minHeight = compact ? 42 : 94;
      var maxHeight = compact ? 168 : 250;
      var next = Math.max(minHeight, Math.min(dom.textInput.scrollHeight || minHeight, maxHeight));
      dom.textInput.style.height = next + 'px';
      dom.textInput.style.overflowY = (dom.textInput.scrollHeight || 0) > maxHeight ? 'auto' : 'hidden';
    }
    dom.analyzeBtn.disabled = !state.ready || state.busy || !value.trim();
  }

  function setBusyUi(busy) {
    dom.analyzeBtn.classList.toggle('is-busy', busy);
    dom.btnLabel.textContent = busy ? (state.taskMode === 'supplement' ? '补充中…' : '解读中…') : '读懂它';
    dom.resultRoot.setAttribute('aria-busy', busy ? 'true' : 'false');
    updateInputUi();
  }

  function cancelCurrent(showMessage) {
    if (!state.busy) return;
    var wasSupplement = state.taskMode === 'supplement';
    try { global.zcj.cancel(); } catch (_) {}
    state.seq += 1;
    state.taskId = null;
    state.busy = false;
    state.inputExpanded = false;
    state.streamRaw = '';
    state.stage = '';
    state.taskMode = 'analyze';
    cancelStreamingFrame();
    setBusyUi(false);
    if (wasSupplement) {
      state.aiSupplement = null;
      if (state.currentResult && state.currentResult.kind === 'dictionary') renderResult(state.currentResult);
      else renderWelcome();
      updateInputUi();
      if (showMessage) showToast('已停止 AI 释义');
      return;
    }
    state.currentResult = null;
    state.aiSupplement = null;
    renderWelcome();
    updateInputUi();
    if (showMessage) showToast('已停止解读');
  }

  function resetWorkspace() {
    if (state.busy) cancelCurrent(false);
    resetFollowupState(true);
    state.seq += 1;
    state.taskMode = 'analyze';
    state.aiSupplement = null;
    state.currentResult = null;
    state.inputExpanded = false;
    state.streamRaw = '';
    state.stage = '';
    cancelStreamingFrame();
    renderWelcome();
    dom.textInput.value = '';
    updateInputUi();
    dom.textInput.focus();
  }

  function startAnalysis(raw) {
    if (!state.ready) return;
    if (typeof raw === 'string' && dom.textInput.value !== raw) {
      dom.textInput.value = raw;
      updateInputUi();
    }
    var text = String(raw == null ? dom.textInput.value : raw).replace(/\r\n?/g, '\n').trim();
    if (!text) {
      showToast('先输入或粘贴想读解的文字');
      dom.textInput.focus();
      return;
    }
    if (Array.from(text).length > MAX_LENGTH) {
      showToast('一次最多解读 3000 个字符，请分段试试。');
      return;
    }
    stopSpeech();
    resetFollowupState(true);
    if (document.body) document.body.classList.add('has-result');
    if (dom.settingsBtn) dom.settingsBtn.hidden = true;
    state.inputExpanded = false;
    if (typeof global.scrollTo === 'function') { try { global.scrollTo(0, 0); } catch (_) {} }
    if (state.busy) {
      try { global.zcj.cancel(); } catch (_) {}
    }
    cancelStreamingFrame();
    var id = ++state.seq;
    state.taskId = id;
    state.busy = true;
    state.currentResult = null;
    state.streamRaw = '';
    state.stage = '';
    state.taskMode = 'analyze';
    state.aiSupplement = null;
    setBusyUi(true);
    renderLoading('正在翻开词典…', 'dictionary');
    Promise.resolve().then(function () {
      return global.zcj.analyze(text, id);
    }).then(function (result) {
      if (state.taskId !== id) return;
      cancelStreamingFrame();
      state.taskId = null;
      state.busy = false;
      state.streamRaw = '';
      setBusyUi(false);
      if (!result || result.kind === 'cancelled') return;
      if (result.kind === 'empty' || result.kind === 'invalid') {
        if (result.message) showToast(result.message);
        renderWelcome();
        updateInputUi();
        return;
      }
      state.currentResult = result;
      renderResult(result);
    }).catch(function (err) {
      if (state.taskId !== id) return;
      cancelStreamingFrame();
      state.taskId = null;
      state.busy = false;
      state.streamRaw = '';
      setBusyUi(false);
      var failure = {
        kind: 'ai-error', query: text, fallbackReason: '', annotation: null,
        message: '解读时遇到了意外问题，可以再试一次。', detail: String(err && err.message || err || '').slice(0, 180)
      };
      state.currentResult = failure;
      renderResult(failure);
    });
  }

  function syncDictionaryAiAction() {
    var btn = dom.resultRoot.querySelector('.dictionary-ai-entry [data-action="explain-with-ai"]');
    if (!btn) return;
    var busy = state.busy && state.taskMode === 'supplement';
    var label = '让 AI 补充释义';
    if (busy) label = 'AI 释义中…';
    else if (state.aiSupplement && state.aiSupplement.status === 'done') label = '重新请 AI 释义';
    else if (state.aiSupplement && state.aiSupplement.status === 'error') label = '再请 AI 释义';
    btn.textContent = label;
    btn.disabled = busy || !state.ready;
  }

  // 词典命中后，用户明确点击才补充一次 AI 释义：保留词典卡，在下方追加独立的 AI 卡片。
  function explainCurrentWithAi() {
    if (!state.ready || state.busy) return;
    var result = state.currentResult;
    if (!result || result.kind !== 'dictionary') return;
    var text = String(result.query || (result.entry && result.entry.title) || '').trim();
    if (!text) return;
    if (!global.zcj || typeof global.zcj.explainWithAi !== 'function') {
      showToast('当前版本暂时无法调用 AI 释义，请更新插件后再试。');
      return;
    }
    stopSpeech();
    cancelStreamingFrame();
    var id = ++state.seq;
    state.taskId = id;
    state.taskMode = 'supplement';
    state.busy = true;
    state.streamRaw = '';
    state.stage = '';
    state.aiSupplement = { status: 'loading', query: text, answer: '', model: '', message: '', detail: '' };
    setBusyUi(true);
    syncDictionaryAiAction();
    var card = renderSupplementCard();
    if (card && typeof card.scrollIntoView === 'function') {
      try {
        var reduceMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
        card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      } catch (_) { try { card.scrollIntoView(); } catch (__) {} }
    }
    Promise.resolve().then(function () {
      return global.zcj.explainWithAi(text, id);
    }).then(function (response) {
      if (state.taskId !== id) return;
      cancelStreamingFrame();
      state.taskId = null;
      state.busy = false;
      state.streamRaw = '';
      state.stage = '';
      state.taskMode = 'analyze';
      if (!response || response.kind === 'cancelled') {
        state.aiSupplement = null;
        setBusyUi(false);
        renderResult(state.currentResult);
        return;
      }
      if (response.kind === 'ai') {
        state.aiSupplement = { status: 'done', query: text, answer: String(response.answer || ''), model: String(response.model || ''), message: '', detail: '' };
      } else if (response.kind === 'empty' || response.kind === 'invalid') {
        state.aiSupplement = { status: 'error', query: text, message: response.message || '没有可解读的文字。', detail: '' };
      } else {
        state.aiSupplement = { status: 'error', query: text, message: response.message || 'AI 这次没能补充释义，可以再试一次。', detail: String(response.detail || '') };
      }
      setBusyUi(false);
      renderSupplementCard();
      syncDictionaryAiAction();
    }).catch(function (err) {
      if (state.taskId !== id) return;
      cancelStreamingFrame();
      state.taskId = null;
      state.busy = false;
      state.streamRaw = '';
      state.stage = '';
      state.taskMode = 'analyze';
      state.aiSupplement = { status: 'error', query: text, message: 'AI 补充释义时遇到了意外问题，可以再试一次。', detail: String(err && err.message || err || '').slice(0, 180) };
      setBusyUi(false);
      renderSupplementCard();
      syncDictionaryAiAction();
    });
  }

  // v2.3「进一步问 AI」：仅围绕当前已得到的词典结果或 AI 回答继续多轮追问。
  function followupContext(result) {
    var r = result || state.currentResult;
    if (!r) return null;
    if (r.kind === 'dictionary' && r.entry) {
      var query = String(r.query || r.entry.title || '').trim();
      if (!query) return null;
      var ctx = { kind: 'dictionary', label: '词典释义', query: query, dictionary: entryToPlainText(r.entry, state.settings) };
      var sup = state.aiSupplement;
      if (sup && sup.status === 'done' && sup.query === query && sup.answer) ctx.supplement = String(sup.answer);
      return ctx;
    }
    if (r.kind === 'ai' && String(r.answer || '').trim()) {
      var q = String(r.query || '').trim();
      if (!q) return null;
      var label = r.mode === 'lexical' ? 'AI 释义' : (r.mode === 'passage' ? '段落解读' : (r.mode === 'sentence' ? '整句解读' : ' AI 解读'));
      return { kind: r.mode || 'ai', label: label, query: q, answer: String(r.answer || '') };
    }
    return null;
  }

  function buildFollowupHistory(messages) {
    var out = [];
    for (var i = 0; i < messages.length - 1; i += 1) {
      var msg = messages[i];
      var next = messages[i + 1];
      if (msg.role === 'user' && next && next.role === 'assistant' && next.status === 'done' && next.content) {
        out.push({ role: 'user', content: String(msg.content || '') });
        out.push({ role: 'assistant', content: String(next.content || '') });
        i += 1;
      }
    }
    return out;
  }

  function updateFollowupControls() {
    var f = state.followup;
    var input = dom.followupInput;
    var value = input ? String(input.value || '') : '';
    if (dom.followupCount) dom.followupCount.textContent = Array.from(value).length + ' / 1000';
    if (dom.followupSend) {
      dom.followupSend.disabled = f.streaming ? false : (!state.ready || !value.trim());
      dom.followupSend.classList.toggle('is-stop', !!f.streaming);
      if (dom.followupSendLabel) dom.followupSendLabel.textContent = f.streaming ? '停止' : '发送';
      dom.followupSend.setAttribute('aria-label', f.streaming ? '停止回答' : '发送追问');
    }
  }

  function syncFollowupUi() {
    var f = state.followup;
    var ctx = followupContext();
    if (!ctx && f.panelOpen) {
      if (f.streaming) stopFollowup();
      f.panelOpen = false;
      if (document.body) document.body.classList.remove('has-followup');
      if (dom.followupPanel) dom.followupPanel.hidden = true;
      if (dom.followupBackdrop) dom.followupBackdrop.hidden = true;
    }
    if (dom.followupBtn) {
      dom.followupBtn.hidden = !ctx || f.panelOpen || !state.ready;
      dom.followupBtn.setAttribute('aria-expanded', f.panelOpen ? 'true' : 'false');
    }
    if (dom.followupContextLabel) {
      var q = ctx ? String(ctx.query || '').replace(/\s+/g, ' ').trim() : '';
      var chars = Array.from(q);
      if (chars.length > 16) q = chars.slice(0, 16).join('') + '…';
      dom.followupContextLabel.textContent = q ? '围绕「' + q + '」继续聊' : '围绕当前释义继续聊';
    }
    updateFollowupControls();
  }

  function resetFollowupState(cancelRequest) {
    var f = state.followup;
    if (cancelRequest && f.streaming) { try { if (global.zcj && typeof global.zcj.cancelFollowUp === 'function') global.zcj.cancelFollowUp(); } catch (_) {} }
    if (f.raf && typeof global.cancelAnimationFrame === 'function') { try { global.cancelAnimationFrame(f.raf); } catch (_) {} }
    f.panelOpen = false;
    f.messages = [];
    f.streaming = false;
    f.taskId = null;
    f.streamRaw = '';
    f.raf = 0;
    f.lastQuestion = '';
    if (document.body) document.body.classList.remove('has-followup');
    if (dom.followupPanel) dom.followupPanel.hidden = true;
    if (dom.followupBackdrop) dom.followupBackdrop.hidden = true;
    if (dom.followupBtn) { dom.followupBtn.hidden = true; dom.followupBtn.setAttribute('aria-expanded', 'false'); }
    if (dom.followupMessages) dom.followupMessages.innerHTML = '';
    if (dom.followupInput) { dom.followupInput.value = ''; dom.followupInput.style.height = ''; }
    updateFollowupControls();
  }

  function scrollFollowupToBottom() {
    var root = dom.followupMessages;
    if (root) root.scrollTop = root.scrollHeight;
  }

  function buildFollowupMessage(msg) {
    var row = el('div', 'followup-msg is-' + msg.role + (msg.status === 'error' ? ' is-error' : '') + (msg.status === 'cancelled' ? ' is-cancelled' : ''));
    row.dataset.role = msg.role;
    row.dataset.status = msg.status || 'done';
    if (msg.role === 'assistant') row.appendChild(el('span', 'followup-avatar', '✦'));
    var bubble = el('div', 'followup-bubble');
    if (msg.role === 'user') {
      bubble.textContent = String(msg.content || '');
    } else {
      var meta = el('div', 'followup-meta');
      meta.appendChild(el('strong', '', msg.status === 'streaming' ? 'AI · 正在思考' : (msg.status === 'done' ? 'AI · 继续讲解' : 'AI · 追问')));
      if (msg.model) meta.appendChild(el('span', '', String(msg.model)));
      bubble.appendChild(meta);
      var body = el('div', 'markdown-body');
      if (msg.status === 'streaming') {
        if (msg.content) body.innerHTML = renderMarkdown(msg.content) + '<span class="stream-cursor" aria-hidden="true"></span>';
        else body.innerHTML = '<span class="followup-pending"><span class="followup-dots" aria-hidden="true"><i></i><i></i><i></i></span>' + escapeHtml(msg.stageLabel || '正在请 AI 继续解释…') + '</span>';
      } else if (msg.status === 'error') {
        body.textContent = String(msg.message || 'AI 这次没能继续回答，可以再问一次。');
      } else {
        body.innerHTML = renderMarkdown(String(msg.content || ''));
      }
      bubble.appendChild(body);
      if (msg.status === 'cancelled') bubble.appendChild(el('span', 'followup-stopped', msg.notice || '已停止回答，可以重新提问。'));
      if (msg.status === 'error' && msg.detail) {
        var detail = document.createElement('details');
        detail.className = 'error-detail';
        detail.appendChild(el('summary', '', '看看问题线索'));
        detail.appendChild(el('code', '', String(msg.detail)));
        bubble.appendChild(detail);
      }
    }
    row.appendChild(bubble);
    return row;
  }

  function renderFollowupMessages() {
    var f = state.followup;
    var root = dom.followupMessages;
    if (!root || !f.panelOpen) return;
    root.innerHTML = '';
    if (!f.messages.length) {
      root.innerHTML = '<div class="followup-empty"><span class="followup-empty-mark" aria-hidden="true">✦</span>'
        + '<h3>把没懂的地方接着问下去</h3>'
        + '<p>我会结合上面的释义和我们的对话来回答。<br>可以问得更细，也可以让我换个说法。</p>'
        + '<div class="followup-suggestions">'
        + '<button class="followup-suggestion" type="button" data-action="followup-suggestion" data-question="能用更通俗的话再解释一遍吗？">能用更通俗的话再解释一遍吗？</button>'
        + '<button class="followup-suggestion" type="button" data-action="followup-suggestion" data-question="能结合生活场景，举两个具体的例子吗？">能结合生活场景，举两个具体的例子吗？</button>'
        + '<button class="followup-suggestion" type="button" data-action="followup-suggestion" data-question="有哪些容易混淆的用法或近义词？">有哪些容易混淆的用法或近义词？</button>'
        + '</div></div>';
    } else {
      f.messages.forEach(function (msg) { root.appendChild(buildFollowupMessage(msg)); });
    }
    scrollFollowupToBottom();
  }

  function growFollowupInput() {
    var input = dom.followupInput;
    if (!input) return;
    input.style.height = 'auto';
    var natural = input.scrollHeight || 44;
    var next = Math.max(44, Math.min(natural, 128));
    input.style.height = next + 'px';
    input.style.overflowY = natural > 128 ? 'auto' : 'hidden';
  }

  function openFollowupPanel() {
    if (!state.ready) { showToast('正在读取设置，请稍候'); return; }
    var ctx = followupContext();
    if (!ctx) { showToast('先查到一个释义或得到 AI 回答，再来继续追问'); return; }
    var f = state.followup;
    f.panelOpen = true;
    if (document.body) document.body.classList.add('has-followup');
    if (dom.followupBackdrop) dom.followupBackdrop.hidden = false;
    if (dom.followupPanel) dom.followupPanel.hidden = false;
    renderFollowupMessages();
    syncFollowupUi();
    if (dom.followupInput) {
      growFollowupInput();
      try { dom.followupInput.focus({ preventScroll: true }); } catch (_) { try { dom.followupInput.focus(); } catch (__) {} }
    }
    scrollFollowupToBottom();
  }

  function closeFollowupPanel() {
    var f = state.followup;
    if (!f.panelOpen) return;
    if (f.streaming) stopFollowup();
    f.panelOpen = false;
    if (document.body) document.body.classList.remove('has-followup');
    if (dom.followupPanel) dom.followupPanel.hidden = true;
    if (dom.followupBackdrop) dom.followupBackdrop.hidden = true;
    syncFollowupUi();
    focusInput();
  }

  function stopFollowup() {
    var f = state.followup;
    if (!f.streaming) return;
    try { if (global.zcj && typeof global.zcj.cancelFollowUp === 'function') global.zcj.cancelFollowUp(); } catch (_) {}
    if (f.raf && typeof global.cancelAnimationFrame === 'function') { try { global.cancelAnimationFrame(f.raf); } catch (_) {} }
    f.raf = 0;
    f.streaming = false;
    f.taskId = null;
    var pending = f.messages[f.messages.length - 1];
    if (pending && pending.role === 'assistant' && pending.status === 'streaming') {
      pending.content = f.streamRaw || pending.content || '';
      pending.status = 'cancelled';
      pending.notice = '已停止回答，可以重新提问。';
    }
    f.streamRaw = '';
    if (f.panelOpen) renderFollowupMessages();
    updateFollowupControls();
  }

  function handleFollowupEvent(event) {
    var f = state.followup;
    if (!f.streaming || !event || event.taskId !== f.taskId) return;
    var pending = f.messages[f.messages.length - 1];
    if (!pending || pending.role !== 'assistant' || pending.status !== 'streaming') return;
    if (event.type === 'status') {
      pending.stageLabel = event.label || pending.stageLabel || '';
      if (f.panelOpen) { renderFollowupMessages(); }
    } else if (event.type === 'delta') {
      f.streamRaw += String(event.delta || '');
      pending.content = f.streamRaw;
      if (!f.panelOpen) return;
      if (f.raf) return;
      if (typeof global.requestAnimationFrame !== 'function') { renderFollowupMessages(); return; }
      f.raf = global.requestAnimationFrame(function () {
        f.raf = 0;
        if (f.panelOpen && f.streaming) renderFollowupMessages();
      });
    }
  }

  function sendFollowup(explicitQuestion) {
    var f = state.followup;
    var ctx = followupContext();
    if (!ctx) { showToast('先查到一个释义或得到 AI 回答，再来继续追问'); return; }
    if (f.streaming) return;
    if (!state.ready) { showToast('正在读取设置，请稍候'); return; }
    if (!global.zcj || typeof global.zcj.followUp !== 'function') { showToast('当前版本暂时无法继续追问，请更新插件后再试。'); return; }
    var raw = explicitQuestion != null ? String(explicitQuestion) : (dom.followupInput ? dom.followupInput.value : '');
    var question = raw.replace(/\r\n?/g, '\n').trim();
    if (!question) { showToast('先输入想继续问的问题'); if (dom.followupInput) dom.followupInput.focus(); return; }
    if (Array.from(question).length > 1000) { showToast('一次追问最多 1000 个字符，请精简后再试。'); return; }
    if (!f.panelOpen) {
      f.panelOpen = true;
      if (document.body) document.body.classList.add('has-followup');
      if (dom.followupBackdrop) dom.followupBackdrop.hidden = false;
      if (dom.followupPanel) dom.followupPanel.hidden = false;
    }
    var history = buildFollowupHistory(f.messages);
    f.messages.push({ role: 'user', content: question, status: 'done' });
    var assistant = { role: 'assistant', content: '', status: 'streaming', model: '', stageLabel: '' };
    f.messages.push(assistant);
    f.lastQuestion = question;
    f.streamRaw = '';
    f.streaming = true;
    var id = ++state.seq;
    f.taskId = id;
    if (dom.followupInput) { dom.followupInput.value = ''; }
    growFollowupInput();
    renderFollowupMessages();
    updateFollowupControls();
    syncFollowupUi();
    Promise.resolve().then(function () {
      return global.zcj.followUp({ context: ctx, history: history, question: question }, id);
    }).then(function (response) {
      if (!f.streaming || f.taskId !== id) return;
      if (f.raf && typeof global.cancelAnimationFrame === 'function') { try { global.cancelAnimationFrame(f.raf); } catch (_) {} }
      f.raf = 0;
      f.streaming = false;
      f.taskId = null;
      if (!response || response.kind === 'cancelled') {
        assistant.content = f.streamRaw || assistant.content || '';
        assistant.status = 'cancelled';
        assistant.notice = '已停止回答，可以重新提问。';
      } else if (response.kind === 'followup') {
        var answer = String(response.answer || f.streamRaw || '');
        if (answer.trim()) {
          assistant.status = 'done';
          assistant.content = answer;
          assistant.model = String(response.model || '');
        } else {
          assistant.status = 'error';
          assistant.message = 'AI 这次没有返回内容，可以再问一次。';
        }
      } else {
        assistant.status = 'error';
        assistant.message = response.message || 'AI 这次没能继续回答，可以再问一次。';
        assistant.detail = String(response.detail || '');
      }
      f.streamRaw = '';
      if (assistant.status === 'error' && dom.followupInput && !dom.followupInput.value) {
        dom.followupInput.value = question;
        growFollowupInput();
      }
      if (f.panelOpen) renderFollowupMessages();
      updateFollowupControls();
    }).catch(function (err) {
      if (!f.streaming || f.taskId !== id) return;
      f.raf = 0;
      f.streaming = false;
      f.taskId = null;
      f.streamRaw = '';
      assistant.status = 'error';
      assistant.message = 'AI 追问时遇到了意外问题，可以再试一次。';
      assistant.detail = String(err && err.message || err || '').slice(0, 180);
      if (dom.followupInput && !dom.followupInput.value) { dom.followupInput.value = question; growFollowupInput(); }
      if (f.panelOpen) renderFollowupMessages();
      updateFollowupControls();
    });
  }

  function showDialog(dialog) {
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') {
      try { dialog.showModal(); return; } catch (_) {}
    }
    dialog.setAttribute('open', '');
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    var isOpen = dialog.open || dialog.hasAttribute('open');
    if (!isOpen) return;
    if (typeof dialog.close === 'function') {
      try { dialog.close(); return; } catch (_) {}
    }
    dialog.removeAttribute('open');
  }

  function syncSettingsFormState() {
    // 「AI 兜底」只管自动兜底；词典底部的手动 AI 释义始终可用，所以模型与深度思考一直可调。
    dom.modelRow.classList.remove('is-disabled');
    dom.modelRow.setAttribute('aria-disabled', 'false');
    dom.deepRow.classList.remove('is-disabled');
    dom.deepRow.setAttribute('aria-disabled', 'false');
    dom.modelSelect.disabled = false;
    dom.settingDeep.disabled = false;
  }

  function optionNode(value, label) {
    var option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
  }

  function populateSettingsForm() {
    var s = state.settings || {};
    dom.settingAi.checked = s.aiEnabled !== false;
    dom.settingDeep.checked = !!s.deepThinking;
    dom.settingSemanticPinyin.checked = !!s.semanticPinyin;
    dom.settingAll.checked = !!s.annotateAll;
    dom.settingSynonyms.checked = s.showSynonyms !== false;
    dom.settingEnglish.checked = s.showEnglish !== false;
    dom.settingRelated.checked = s.showRelated !== false;
    dom.modelSelect.innerHTML = '';
    dom.modelSelect.appendChild(optionNode('', state.models.length ? '跟随 uTools 默认模型' : '跟随 uTools 默认模型（当前未读取到模型列表）'));
    var seen = {};
    state.models.forEach(function (model) {
      if (!model || !model.id || seen[model.id]) return;
      seen[model.id] = true;
      dom.modelSelect.appendChild(optionNode(String(model.id), String(model.label || model.id)));
    });
    if (s.model && !seen[s.model]) dom.modelSelect.appendChild(optionNode(String(s.model), String(s.model) + '（当前设置）'));
    dom.modelSelect.value = s.model || '';
    syncSettingsFormState();
  }

  function openSettings() {
    if (!state.ready) { showToast('正在读取设置，请稍候'); return; }
    populateSettingsForm();
    showDialog(dom.settingsDialog);
  }

  function handleSaveSettings(event) {
    event.preventDefault();
    var before = state.settings || {};
    var patch = {
      aiEnabled: !!dom.settingAi.checked,
      model: dom.modelSelect.value || '',
      deepThinking: !!dom.settingDeep.checked,
      semanticPinyin: !!dom.settingSemanticPinyin.checked,
      annotateAll: !!dom.settingAll.checked,
      showSynonyms: !!dom.settingSynonyms.checked,
      showEnglish: !!dom.settingEnglish.checked,
      showRelated: !!dom.settingRelated.checked
    };
    var saved = null;
    try { saved = global.zcj.saveSettings(patch); } catch (_) { saved = null; }
    if (!saved || typeof saved !== 'object') {
      if (!saved) { showToast('设置没有保存成功，请再试一次。'); return; }
      saved = Object.assign({}, state.settings, patch);
    }
    state.settings = Object.assign({}, state.settings, saved);
    closeDialog(dom.settingsDialog);
    var semanticChanged = !!before.semanticPinyin !== !!state.settings.semanticPinyin;
    showToast(semanticChanged ? '设置已保存，AI 语义审音将在下次解读时生效' : '设置已保存');
    var viewChanged = ['annotateAll', 'showSynonyms', 'showEnglish', 'showRelated'].some(function (key) {
      return !!before[key] !== !!state.settings[key];
    });
    if (viewChanged && !state.busy && state.currentResult) renderResult(state.currentResult);
  }

  function pinyinForGlyph(ch) {
    var annotation = state.currentResult && state.currentResult.annotation;
    var tokens = annotation && annotation.tokens || [];
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].text === ch && tokens[i].pinyin) return tokens[i].pinyin;
    }
    return '';
  }

  function openGlossary(char, pinyin) {
    if (!state.ready) { showToast('词典还在准备中，请稍候'); return; }
    var chars = Array.from(String(char || '').trim());
    if (!chars.length) return;
    var glyph = chars[0];
    var token = ++state.glossaryToken;
    state.glossaryChar = glyph;
    state.glossaryPinyin = pinyin || pinyinForGlyph(glyph) || '';
    dom.glossaryHeading.innerHTML = '';
    var headword = el('span', 'headword');
    headword.lang = 'zh-CN';
    appendRubyTitle(headword, glyph, state.glossaryPinyin);
    dom.glossaryHeading.appendChild(headword);
    dom.glossaryBody.innerHTML = '';
    var loading = el('div', 'glossary-loading');
    loading.appendChild(el('span', 'stream-spinner'));
    loading.appendChild(el('span', '', '正在翻汉典与萌典…'));
    dom.glossaryBody.appendChild(loading);
    showDialog(dom.glossaryDialog);
    Promise.resolve().then(function () { return global.zcj.lookupPublic(glyph); }).then(function (lookup) {
      if (token !== state.glossaryToken) return;
      if (lookup && lookup.found && lookup.primary) renderGlossaryLookup(lookup, glyph);
      else renderGlossaryEmpty(lookup, glyph);
    }).catch(function () {
      if (token !== state.glossaryToken) return;
      renderGlossaryEmpty({ reason: 'unavailable' }, glyph);
    });
  }

  function renderGlossaryLookup(lookup, char) {
    var entry = lookup.primary;
    dom.glossaryBody.innerHTML = '';
    dom.glossaryBody.scrollTop = 0;
    var wrap = el('div', 'glossary-entry');
    var meta = el('div', 'entry-meta');
    meta.appendChild(el('span', 'source-badge source-' + (entry.source === 'moedict' ? 'moedict' : 'zdic'), sourceName(entry) + ' · 词典'));
    meta.appendChild(el('span', '', '公共词典收录'));
    if (entry.originalTitle && entry.originalTitle !== entry.title) {
      meta.appendChild(el('span', 'meta-dot', '·'));
      meta.appendChild(el('span', '', '原词 ' + entry.originalTitle));
    }
    wrap.appendChild(meta);
    if (lookup.notice) {
      var notice = el('div', 'inline-notice neutral');
      notice.appendChild(el('span', 'notice-icon', '✦'));
      notice.appendChild(el('span', '', lookup.notice));
      wrap.appendChild(notice);
    }
    wrap.appendChild(buildDictionaryContent(entry));
    var foot = el('div', 'glossary-foot');
    foot.appendChild(el('span', '', '小笺摘自' + sourceName(entry) + '，点原页可看完整条目'));
    foot.appendChild(buildOpenSourceButton('打开' + sourceName(entry) + '原页', entry.url));
    wrap.appendChild(foot);
    dom.glossaryBody.appendChild(wrap);
  }

  function renderGlossaryEmpty(lookup, char) {
    dom.glossaryBody.innerHTML = '';
    dom.glossaryBody.scrollTop = 0;
    var unavailable = lookup && lookup.reason === 'unavailable';
    var box = el('div', 'glossary-empty');
    var art = el('div', 'tiny-mascot');
    art.appendChild(cloneMascot());
    box.appendChild(art);
    box.appendChild(el('h3', '', unavailable ? '词典这次没连上' : '小笺里暂时没翻到「' + char + '」'));
    box.appendChild(el('p', '', unavailable ? '汉典和萌典暂时没有回应，可以稍后再点一次。' : '两本公共词典里暂时都没有它的条目。可以再查一次，或请 AI 结合字形和使用场景试着解释。'));
    var actions = el('div', 'state-actions');
    var retry = el('button', 'secondary-btn', '再查一次');
    retry.type = 'button';
    retry.dataset.action = 'glossary-retry';
    actions.appendChild(retry);
    var askAi = el('button', 'primary-btn', '用 AI 解读这个字');
    askAi.type = 'button';
    askAi.dataset.action = 'glossary-ai';
    actions.appendChild(askAi);
    box.appendChild(actions);
    dom.glossaryBody.appendChild(box);
  }

  function copyText(text, okMessage) {
    try {
      if (global.zcj && global.zcj.copyText(text)) { showToast(okMessage); return; }
    } catch (_) {}
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      global.navigator.clipboard.writeText(text).then(function () { showToast(okMessage); }, function () { showToast('没能复制，请手动选择文字。'); });
    } else {
      showToast('没能复制，请手动选择文字。');
    }
  }

  function openUrl(url) {
    var cleaned = safeUrl(url);
    if (!cleaned) { showToast('这个链接暂时打不开。'); return; }
    try { if (global.zcj && global.zcj.openExternal(cleaned)) return; } catch (_) {}
    showToast('没能打开来源页面，请稍后再试。');
  }

  function toggleAnnotations() {
    if (!state.currentResult || !state.currentResult.annotation) return;
    var next = !state.settings.annotateAll;
    var saved = null;
    try { saved = global.zcj.saveSettings({ annotateAll: next }); } catch (_) { saved = null; }
    if (saved && typeof saved === 'object') state.settings = Object.assign({}, state.settings, saved);
    else state.settings.annotateAll = next;
    var panel = dom.resultRoot.querySelector('.source-panel');
    if (panel && panel.parentNode) {
      var fresh = buildSourcePanel(state.currentResult.annotation, state.settings);
      panel.parentNode.replaceChild(fresh, panel);
    }
  }

  function enableAiAndRetry() {
    var query = state.currentResult && state.currentResult.query || '';
    var saved = null;
    try { saved = global.zcj.saveSettings({ aiEnabled: true }); } catch (_) { saved = null; }
    if (!saved) { showToast('没能开启 AI，请到设置里再试一次。'); return; }
    state.settings = Object.assign({}, state.settings, saved);
    showToast('已开启 AI 兜底，接着读。');
    if (query) startAnalysis(query);
  }

  function handleDocumentClick(event) {
    var target = event.target && typeof event.target.closest === 'function'
      ? event.target.closest('[data-glyph],[data-open-url],[data-open-source],[data-action]') : null;
    if (!target) return;
    if (target.dataset.glyph) {
      var rt = target.querySelector('rt');
      openGlossary(target.dataset.glyph, rt ? rt.textContent : '');
      return;
    }
    if (target.dataset.openUrl) { openUrl(target.dataset.openUrl); return; }
    if (target.dataset.openSource) { openUrl(SOURCE_URLS[target.dataset.openSource]); return; }
    var action = target.dataset.action;
    if (action === 'speak') {
      toggleSpeech(target.dataset.speechKind || '');
    } else if (action === 'copy-entry') {
      if (state.currentResult && state.currentResult.kind === 'dictionary') copyText(entryToPlainText(state.currentResult.entry, state.settings), '释义已复制');
    } else if (action === 'copy-ai') {
      if (state.currentResult && state.currentResult.kind === 'ai') copyText(state.currentResult.answer, 'AI 回答已复制');
    } else if (action === 'copy-supplement-ai') {
      if (state.aiSupplement && state.aiSupplement.status === 'done') copyText(state.aiSupplement.answer, 'AI 回答已复制');
    } else if (action === 'explain-with-ai') {
      explainCurrentWithAi();
    } else if (action === 'open-followup') {
      openFollowupPanel();
    } else if (action === 'close-followup') {
      closeFollowupPanel();
    } else if (action === 'send-followup') {
      if (state.followup.streaming) stopFollowup();
      else sendFollowup();
    } else if (action === 'followup-suggestion') {
      sendFollowup(target.dataset.question || '');
    } else if (action === 'lookup-word') {
      var word = String(target.dataset.word || '').trim();
      if (!word) return;
      dom.textInput.value = word;
      startAnalysis(word);
    } else if (action === 'cancel') {
      cancelCurrent(true);
    } else if (action === 'toggle-annotations') {
      toggleAnnotations();
    } else if (action === 'open-settings') {
      openSettings();
    } else if (action === 'retry') {
      if (state.currentResult && state.currentResult.query) startAnalysis(state.currentResult.query);
    } else if (action === 'enable-ai-retry') {
      enableAiAndRetry();
    } else if (action === 'glossary-retry') {
      openGlossary(state.glossaryChar, state.glossaryPinyin);
    } else if (action === 'glossary-ai') {
      var glyph = state.glossaryChar;
      state.glossaryToken += 1;
      closeDialog(dom.glossaryDialog);
      dom.textInput.value = glyph;
      updateInputUi();
      startAnalysis(glyph);
    }
  }

  function handleDocumentKeydown(event) {
    if (event.key === 'Escape') {
      // Esc 交给已打开的弹窗自行处理；输入法取消候选、按键长按和带修饰键的组合键也不抢占。
      if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if ((dom.settingsDialog && dom.settingsDialog.open) || (dom.glossaryDialog && dom.glossaryDialog.open)) return;
      // 追问抽屉打开时，Esc 先收起聊天；回到主界面后再按 Esc 清空主输入框。
      if (state.followup.panelOpen) { event.preventDefault(); closeFollowupPanel(); return; }
      event.preventDefault();
      resetWorkspace();
      return;
    }
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    var target = event.target && typeof event.target.closest === 'function' ? event.target.closest('[data-glyph]') : null;
    if (!target) return;
    event.preventDefault();
    var rt = target.querySelector('rt');
    openGlossary(target.dataset.glyph, rt ? rt.textContent : '');
  }

  function bindEvents() {
    global.addEventListener('pagehide', stopSpeech);
    dom.textInput.addEventListener('input', function () {
      state.inputExpanded = true;
      updateInputUi();
    });
    // 粘贴后等浏览器完成一次赋值，再自动解读；超过上限的内容先交给用户确认，不静默截断。
    dom.textInput.addEventListener('paste', function () {
      setTimeout(function () {
        updateInputUi();
        var pasted = dom.textInput.value || '';
        if (!pasted.trim()) return;
        if (Array.from(pasted.trim()).length > MAX_LENGTH) { showToast('粘贴的内容超过 3000 个字符，请保留想要解读的一段。'); return; }
        if (!state.busy && state.ready) startAnalysis();
      }, 40);
    });
    dom.textInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        if (!state.busy) startAnalysis();
      }
    });
    dom.analyzeBtn.addEventListener('click', function () { if (!state.busy) startAnalysis(); });
    dom.clearBtn.addEventListener('click', resetWorkspace);
    dom.examples.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var text = chip.dataset.example || '';
        dom.textInput.value = text;
        updateInputUi();
        startAnalysis(text);
      });
    });
    dom.settingsBtn.addEventListener('click', openSettings);
    if (dom.followupBackdrop) dom.followupBackdrop.addEventListener('click', closeFollowupPanel);
    if (dom.followupInput) {
      dom.followupInput.addEventListener('input', function () { updateFollowupControls(); growFollowupInput(); });
      dom.followupInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          if (!state.followup.streaming) sendFollowup();
        }
      });
    }
    dom.settingsClose.addEventListener('click', function () { closeDialog(dom.settingsDialog); });
    dom.settingsCancel.addEventListener('click', function () { closeDialog(dom.settingsDialog); });
    dom.settingAi.addEventListener('change', syncSettingsFormState);
    dom.settingsForm.addEventListener('submit', handleSaveSettings);
    dom.glossaryClose.addEventListener('click', function () { state.glossaryToken += 1; closeDialog(dom.glossaryDialog); });
    dom.glossaryDialog.addEventListener('close', function () { state.glossaryToken += 1; });
    [dom.settingsDialog, dom.glossaryDialog].forEach(function (dialog) {
      dialog.addEventListener('click', function (event) {
        if (event.target === dialog) {
          if (dialog === dom.glossaryDialog) state.glossaryToken += 1;
          closeDialog(dialog);
        }
      });
    });
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleDocumentKeydown);
  }

  function startPendingAuto() {
    var pending = state.pendingAutoText;
    state.pendingAutoText = '';
    if (pending && dom.textInput.value.trim() === pending.trim()) startAnalysis(pending);
  }

  function focusInput() {
    if (!dom.textInput) return;
    try { dom.textInput.focus({ preventScroll: true }); }
    catch (_) { try { dom.textInput.focus(); } catch (__) {} }
  }

  function boot() {
    initDom();
    bindEvents();
    renderWelcome();
    updateInputUi();
    focusInput();
    if (!global.zcj || typeof global.zcj.analyze !== 'function') { renderFatal(); return; }
    try { global.zcj.onEvent(handleEvent); } catch (_) {}
    if (typeof global.zcj.onEnter === 'function') {
      global.zcj.onEnter(function (info) {
        if (!info) return;
        if (info.type !== 'over' && info.type !== 'regex') { focusInput(); return; }
        var value = String(info.payload || '').replace(/\r\n?/g, '\n').trim();
        if (!value) return;
        if (Array.from(value).length > MAX_LENGTH) { showToast('选中的文字超过 3000 个字符，请分段粘贴。'); return; }
        dom.textInput.value = value;
        updateInputUi();
        if (state.ready) startAnalysis(value);
        else state.pendingAutoText = value;
      });
    }
    Promise.resolve().then(function () { return global.zcj.init(); }).then(function (info) {
      var settings = info && info.settings || {};
      state.settings = Object.assign({}, state.settings, settings);
      state.models = Array.isArray(info && info.models) ? info.models : [];
      state.ready = true;
      updateInputUi();
      startPendingAuto();
    }).catch(function () {
      state.ready = true;
      updateInputUi();
      showToast('设置读取失败，先使用默认设置。');
      startPendingAuto();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();



})(typeof window !== 'undefined' ? window : globalThis);
