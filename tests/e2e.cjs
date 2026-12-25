// 浏览器端实机验收：Edge + playwright-core，模拟 uTools 提供的 zcj 桥；词典条目取自真实夹具。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const ROOT = path.resolve(__dirname, '..');
const PLUGIN = path.join(ROOT, 'plugin');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const { parseZdic } = require(path.join(PLUGIN, 'core', 'adapter-zdic.js'));
const { parseMoedict } = require(path.join(PLUGIN, 'core', 'adapter-moedict.js'));
const { classifyText, buildAnnotation, fillRemotePinyin } = require(path.join(PLUGIN, 'core', 'text.js'));
const { applyPronunciationReview } = require(path.join(PLUGIN, 'core', 'pronunciation.js'));
const raw = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const entries = {};
entries['龘'] = parseZdic(raw('_zdic-龘.html'), '龘');
entries['𠮷'] = parseZdic(raw('_zdic-𠮷.html'), '𠮷');
entries['踌躇满志'] = parseZdic(raw('_zdic-踌躇满志.html'), '踌躇满志');
entries['一败涂地'] = parseZdic(raw('_zdic-一败涂地.html'), '一败涂地');
entries['生僻'] = parseZdic(raw('_zdic-生僻.html'), '生僻');
entries['练习'] = parseZdic(raw('_zdic-练习.html'), '练习');
entries['山'] = parseZdic(raw('_zdic-山.html'), '山');
entries['怡然自得'] = parseZdic(raw('_zdic-怡然自得.html'), '怡然自得');
entries['垂头丧气'] = parseZdic(raw('_zdic-垂头丧气.html'), '垂头丧气');
entries['山东'] = parseZdic(raw('_zdic-山东.html'), '山东');
// 仅用于验证多读音界面：在「练习」夹具副本上增加第二组读音，不是真实词典数据。
const polyphonicEntry = JSON.parse(JSON.stringify(entries['练习']));
polyphonicEntry.title = '行行';
polyphonicEntry.pinyin = 'xíng háng';
polyphonicEntry.zhuyin = 'ㄒㄧㄥˊ ㄏㄤˊ';
polyphonicEntry.readings = [
  Object.assign({}, polyphonicEntry.readings[0], { pinyin: 'xíng háng', zhuyin: 'ㄒㄧㄥˊ ㄏㄤˊ' }),
  Object.assign({}, polyphonicEntry.readings[0], { pinyin: 'háng xíng', zhuyin: 'ㄏㄤˊ ㄒㄧㄥˊ' })
];
entries['多音渲染测试'] = polyphonicEntry;
// 仅用于验证词条朗读会带上页面显示的注音：合成「神祇」条目，不是实时词典数据。
const shenqiEntry = JSON.parse(JSON.stringify(entries['练习']));
shenqiEntry.title = '神祇';
shenqiEntry.pinyin = 'shén qí';
shenqiEntry.readings = [Object.assign({}, shenqiEntry.readings[0], { pinyin: 'shén qí' })];
entries['神祇'] = shenqiEntry;
const moeFailure = parseMoedict(JSON.parse(raw('moe-一敗塗地.json')), '一败涂地');
const passage = '暮色四合，檐角的铜铃被晚风轻轻摇响。老周的铺子里，砚台边搁着一枚龘字木雕，墙角那幅题着「𠮷光片羽」的旧匾早已褪色。他摩挲着温润的竹简，忽然觉得，日子就像檐下水洼里晃动的灯影，看似抓不住，却总能在不经意间照亮归途。';
const passageAnnotation = fillRemotePinyin(buildAnnotation(passage), { '𠮷': 'jí' });
const passageAnswer = [
  '## 一句话读懂',
  '',
  '这段话写的是一位叫老周的手艺人，在暮色中的旧铺子里与旧物相伴，从寻常的灯光里读出了生活的温柔与盼望。',
  '',
  '## 细致拆解',
  '',
  '- **暮色里的铺子**：晚风、铜铃和渐暗的天色先铺开一幅安静的傍晚图景。',
  '- **旧物有故事**：龘字木雕与「𠮷光片羽」的褪色旧匾，暗示老周珍视传统手艺与零散却珍贵的往事。',
  '- **由物及心**：摩挲竹简的动作很轻，却让人看到他对手艺的眷恋。',
  '- **灯影的比喻**：水洼里的灯影看似抓不住，却仍能照亮归途，象征平凡日子里那些短暂却真实的美好。',
  '',
  '## 语气与用法',
  '',
  '整体是**温柔、怀旧而克制**的散文笔调。它不直接说“我很怀念”，而是借景物和动作慢慢托出情绪；结尾由眼前的灯影转向人生感悟，让画面有了余韵。',
  '',
  '> 读的时候，可以把语速放慢，把「晃动的灯影」和「照亮归途」轻轻连起来。'
].join('\n');
const fallbackAnswer = [
  '## 一句话读懂',
  '',
  '“赛博孟德尔”不是规范汉语词典里稳定收录的词，更像一个把**赛博**与**孟德尔**拼在一起的网络造词。',
  '',
  '## 细致拆解',
  '',
  '- **赛博**：音译自 cyber，常让人联想到网络空间、数字化、控制技术，也带一点科幻质感。',
  '- **孟德尔**：通常指遗传学奠基人格雷戈尔·孟德尔，他的名字容易让人想到遗传、豌豆杂交与规律推演。',
  '- **合起来**：可能是在调侃用算法或数据“培育”某种新东西，也可能只是带有戏谑意味的网名。',
  '',
  '## 语气与用法',
  '',
  '这个词带有**戏仿和玩梗**的味道，并非学术术语。具体含义要看它出现在哪儿；如果没有上下文，上面的拆解属于推测，而不是词典定论。'
].join('\n');
const supplementAnswer = [
  '## 补充用法',
  '',
  '动词，表示为了熟练而反复做某事。日常可以说「每天练习半小时口语」，也可以说「练习本上写满了字」。',
  '',
  '## 语境与搭配',
  '',
  '- **学习场景**：练习写字、练习发音、练习开车。',
  '- **名词用法**：做练习、练习题、练习本。',
  '',
  '> 与「学习」相比，「练习」更强调反复动手实践。'
].join('\n');
const followupAnswers = [
  [
    '## 换个更直白的说法',
    '',
    '这里的「练习」就是**把一件事反复做，让动作越来越熟**。比如刚学写字时，一笔一画照着字帖写，就是在练习。',
    '',
    '> 重点不在一次做得多好，而在愿不愿意再做一遍。'
  ].join('\n'),
  [
    '## 再举两个生活里的例子',
    '',
    '- **课堂上**：老师让大家练习新学的句型，先跟着读，再自己造句。',
    '- **生活里**：周末去河边练习划船，一开始找不准方向，多试几次就稳了。',
    '',
    '这两个场景都强调：先从生疏开始，靠反复尝试慢慢变熟练。'
  ].join('\n'),
  [
    '## 每天进步一点点',
    '',
    '把「练习」想成给能力浇水：今天读准一个音，明天写顺一个笔画，看起来很小，积累起来却会变成真正的熟练。'
  ].join('\n')
];
// 仅用于浏览器验证审音徽标与 ruby 更新：模拟语义审音已返回的注音结果，不代表真实模型输出。
const reviewDemo = '齐明盛服';
const reviewLocal = buildAnnotation(reviewDemo);
const reviewApplied = applyPronunciationReview(reviewLocal, [{ index: 0, char: '齐', pinyin: 'zhāi' }]);
const reviewAnswer = [
  '## 一句话读懂',
  '',
  '「齐明盛服」出自《中庸》。“齐”在这里读 zhāi，通“斋”，是斋戒的意思，不是整齐的齐。',
  '',
  '## 细致拆解',
  '',
  '- “齐明盛服”指斋戒沐浴、穿戴庄重的礼服。'
].join('\n');
const reviewDemoAnnotations = {
  applied: Object.assign({}, reviewApplied.annotation, { review: { source: 'ai', status: 'applied', changed: reviewApplied.changes.length, corrections: reviewApplied.changes.map((item) => Object.assign({}, item)) } }),
  local: Object.assign({}, reviewLocal, { review: { source: 'local', status: 'fallback', reason: 'request-failed', changed: 0 } })
};
const mock = { entries, passage, passageAnnotation, passageAnswer, fallbackAnswer, supplementAnswer, followupAnswers, delay: 26, reviewDemo, reviewAnswer, reviewDemoAnnotations };

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--disable-features=msEdgeSidebarV2', '--hide-scrollbars'] });
  const errors = [];
  const passed = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1000, height: 780 }, deviceScaleFactor: 1, locale: 'zh-CN', colorScheme: 'light' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.addInitScript(({ entries, passage, passageAnnotation, passageAnswer, fallbackAnswer, supplementAnswer, followupAnswers, reviewDemo, reviewAnswer, reviewDemoAnnotations }) => {
      const settings = { aiEnabled: true, model: '', deepThinking: false, semanticPinyin: false, annotateAll: false, showSynonyms: true, showEnglish: true, showRelated: true };
      const models = [{ id: 'deepseek-v3', label: 'DeepSeek V3' }, { id: 'qwen-max', label: '通义千问 Max' }];
      let listener = null, enterListener = null, activeId = null, followupId = null;
      const calls = { analyze: [], explainWithAi: [], followUp: [], followupCancelled: [], copy: [], opened: [], saved: [], lookups: [], cancelled: [] };
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const isActive = (id) => activeId === id || followupId === id;
      const emit = (event, id) => { if (isActive(id) && listener) listener(Object.assign({}, event, { taskId: id })); };
      const status = (stage, label, id) => emit({ type: 'status', stage, label }, id);
      const stream = async (id, answer) => { status('ai', 'AI 正在解读…', id); await wait(80); for (let i = 0; i < answer.length; i += 13) { if (!isActive(id)) return false; emit({ type: 'delta', delta: answer.slice(i, i + 13) }, id); await wait(window.__mock.slow ? 500 : (window.__mock.chunkDelay || 14)); } return isActive(id); };
      const annotationFor = (raw) => raw === passage ? passageAnnotation : raw === reviewDemo && settings.semanticPinyin ? (window.__mock.reviewAsFallback ? reviewDemoAnnotations.local : reviewDemoAnnotations.applied) : { tokens: Array.from(raw).map((ch, index) => ({ text: ch, pinyin: '', isHan: /\p{Script=Han}/u.test(ch), rare: false, index })), hanCount: Array.from(raw).filter((ch) => /\p{Script=Han}/u.test(ch)).length, rareCount: 0, rareChars: [], needsRemote: [] };
      window.__mock = { settings, calls, cancelPending: false, fireEnter(info) { if (enterListener) enterListener(info); } };
      window.zcj = {
        onEvent(cb) { listener = cb; }, onEnter(cb) { enterListener = cb; },
        async init() { return { settings: Object.assign({}, settings), models }; },
        saveSettings(patch) { Object.assign(settings, patch); calls.saved.push(Object.assign({}, patch)); return Object.assign({}, settings); },
        async lookupPublic(term) { calls.lookups.push(term); const primary = entries[term]; return primary ? { found: true, primary, secondary: null, statuses: { zdic: 'found', moedict: 'not-found' }, notice: '' } : { found: false, primary: null, secondary: null, statuses: { zdic: 'not-found', moedict: 'not-found' }, notice: '' }; },
        copyText(text) { calls.copy.push(text); return true; },
        openExternal(url) { calls.opened.push(url); return true; },
        cancel() { calls.cancelled.push(activeId); activeId = null; },
        cancelFollowUp() { calls.followupCancelled.push(followupId); followupId = null; },
        async followUp(payload, id) {
          followupId = id;
          calls.followUp.push({ id, context: payload.context, history: payload.history, question: payload.question, aiEnabled: settings.aiEnabled, model: settings.model, deepThinking: settings.deepThinking });
          if (window.__mock.failFollowup) { window.__mock.failFollowup = false; await wait(40); throw new Error('follow-up network down'); }
          const answer = followupAnswers[Math.min(calls.followUp.length - 1, followupAnswers.length - 1)];
          if (!(await stream(id, answer))) return { kind: 'cancelled', taskId: id };
          return { kind: 'followup', mode: 'followup', query: payload.context.query, question: payload.question, answer, model: settings.model || 'deepseek-v3', taskId: id };
        },
        async analyze(raw, id) {
          activeId = id; calls.analyze.push({ raw, id });
          if (entries[raw]) { await wait(140); if (activeId !== id) return { kind: 'cancelled', taskId: id }; status('dictionary', '正在翻汉典与萌典…', id); await wait(100); const secondary = raw === '一败涂地' ? window.__mock.moeFailure : null; return { kind: 'dictionary', query: raw, classification: { mode: 'lexical', type: raw.length === 1 ? 'char' : 'lexical', label: raw.length === 1 ? '单字' : '字词', term: raw }, entry: entries[raw], secondary, statuses: { zdic: 'found', moedict: secondary ? 'found' : 'not-found' }, notice: '', taskId: id }; }
          const annotation = annotationFor(raw);
          if (!settings.aiEnabled) { status('dictionary', '正在翻汉典与萌典…', id); await wait(180); return { kind: 'needs-ai', query: raw, fallbackReason: raw === passage ? 'passage' : 'miss', annotation, mode: raw === passage ? 'passage' : 'lexical', taskId: id }; }
          const answer = raw === passage ? passageAnswer : raw === '赛博孟德尔' ? fallbackAnswer : raw === reviewDemo ? reviewAnswer : '## 一句话读懂\n\n这是模拟 AI 回答。';
          if (!(await stream(id, answer))) return { kind: 'cancelled', taskId: id };
          return { kind: 'ai', query: raw, mode: raw === passage ? 'passage' : 'lexical', answer, model: settings.model || 'deepseek-v3', fallbackReason: raw === '赛博孟德尔' ? 'miss' : 'passage', annotation, taskId: id };
        },
        async explainWithAi(raw, id) {
          activeId = id;
          calls.explainWithAi.push({ raw, id, aiEnabled: settings.aiEnabled, model: settings.model, deepThinking: settings.deepThinking });
          if (window.__mock.failSupplement) {
            window.__mock.failSupplement = false;
            await wait(40);
            throw new Error('supplement network down');
          }
          const answer = raw === '练习' ? supplementAnswer : '## 补充用法\n\n这是模拟 AI 补充释义。';
          if (!(await stream(id, answer))) return { kind: 'cancelled', taskId: id };
          return { kind: 'ai', mode: 'lexical', supplement: true, purpose: 'dictionary-explanation', query: raw, answer, model: settings.model || 'deepseek-v3', taskId: id };
        }
      };
    }, Object.assign({}, mock, { moeFailure }));
    await page.addInitScript((moe) => { window.__moe = moe; }, moeFailure);
    await page.goto(pathToFileURL(path.join(PLUGIN, 'index.html')).href);
    // v2.4：用可控的语音队列替代系统 TTS，验收只断言调用与界面状态，不让自动化测试真的出声。
    await page.addInitScript(() => {
      const speech = {
        spoken: [], cancelCount: 0, speaking: false, failSpeak: false,
        voices: [
          { name: 'Fake Remote CN', lang: 'zh-CN', localService: false },
          { name: 'Microsoft Huihui Desktop', lang: 'zh-CN', localService: true },
          { name: 'Fake English', lang: 'en-US', localService: true }
        ],
        finishLast() { const u = this.spoken[this.spoken.length - 1]; if (u && typeof u.onend === 'function') u.onend({ type: 'end', charIndex: u.text.length }); this.speaking = false; },
        failLast(error) { const u = this.spoken[this.spoken.length - 1]; this.speaking = false; if (u && typeof u.onerror === 'function') u.onerror({ error: error || 'synthesis-failed' }); }
      };
      class FakeUtterance {
        constructor(text) { this.text = text; this.lang = ''; this.voice = null; this.rate = 1; this.pitch = 1; this.volume = 1; this.onend = null; this.onerror = null; }
      }
      const synth = {
        speak(utterance) { if (speech.failSpeak) { speech.failSpeak = false; throw new Error('speech-dispatcher unavailable'); } speech.speaking = true; speech.spoken.push(utterance); },
        cancel() { speech.cancelCount += 1; speech.speaking = false; },
        getVoices() { return speech.voices.slice(); }
      };
      speech.synth = synth; speech.Utterance = FakeUtterance;
      window.__speech = speech;
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: FakeUtterance });
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    });
    await page.goto(pathToFileURL(path.join(PLUGIN, 'index.html')).href);
    await page.waitForFunction(() => window.zcj && window.__mock);
    // Make secondary entry available without serializing twice.
    await page.evaluate((moe) => { window.__mock.moeFailure = moe; }, moeFailure);
    await page.waitForSelector('#analyzeBtn');
    await page.waitForTimeout(200);
    assert.equal(await page.title(), '字词句释义');
    assert.equal(await page.locator('h1').count(), 0, '顶部品牌栏已移除，不应再有页面标题');
    assert.equal(await page.locator('.topbar').count(), 0, '顶部品牌栏已移除');
    assert.equal(await page.locator('.composer .composer-actions #settingsBtn').count(), 1, '设置按钮应放在输入区操作栏');
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '欢迎态应显示设置按钮');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), true, '还没有结果时不显示进一步问 AI 入口');
    const initialHint = await page.locator('.enter-hint').innerText();
    assert.ok(/Esc\s*清空/.test(initialHint), '欢迎页应提示 Esc 清空快捷键：' + initialHint);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput', '打开面板应自动聚焦输入框');
    await page.locator('#textInput').evaluate((el) => el.blur());
    assert.notEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput');
    await page.evaluate(() => window.__mock.fireEnter({ type: 'text', code: 'e2e', payload: '', selected: false }));
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput', '再次进入插件（非选中文本）应重新聚焦输入框');
    assert.equal(await page.locator('.welcome-card').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '欢迎页不应横向溢出');
    await page.screenshot({ path: path.join(SHOTS, '01-welcome.png') });
    passed.push('欢迎页：无顶部品牌栏、初始状态、无横向溢出，打开与再次进入都自动聚焦输入框');

    // 粘贴整段：浏览器 paste 事件自动触发解读，不用再点按钮。
    await page.locator('#textInput').fill(passage);
    await page.evaluate(() => document.querySelector('#textInput').dispatchEvent(new Event('paste', { bubbles: true })));
    await page.waitForSelector('#streamingCard');
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    assert.equal((await page.locator('.calls-placeholder').count()), 0);
    assert.equal(await page.evaluate(() => window.__mock.calls.analyze.length), 1);
    assert.equal(await page.evaluate(() => window.__mock.calls.analyze[0].raw), passage);
    assert.equal(await page.locator('.ai-card .ai-title').innerText(), '段落解读');
    assert.equal(await page.locator('.ai-card .source-badge').first().innerText(), 'AI · 解读');
    assert.equal(await page.locator('.markdown-body h2').count(), 3);
    assert.equal(await page.locator('.markdown-body li').count(), 4);
    assert.equal(await page.locator('.markdown-body blockquote').count(), 1);
    const rare = await page.locator('.annotated-text ruby.is-rare').evaluateAll((els) => els.map((e) => ({ ch: e.childNodes[0].textContent, py: e.querySelector('rt').textContent })));
    assert.deepEqual(rare, [{ ch: '龘', py: 'dá' }, { ch: '𠮷', py: 'jí' }]);
    assert.ok((await page.locator('.annotated-text rt').count()) === 2, '默认只给生僻字加 ruby');
    assert.equal((await page.locator('.answer-heading .answer-model').innerText()).includes('deepseek-v3'), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '段落结果不应横向溢出');
    await page.screenshot({ path: path.join(SHOTS, '02-paragraph-top.png') });
    await page.screenshot({ path: path.join(SHOTS, '02-paragraph-full.png'), fullPage: true });
    passed.push('粘贴段落：自动分析、流式收束、Markdown 排版、龘 dá / 𠮷 jí 原生 ruby');

    // 点击 ruby 打开小笺。
    await page.locator('.annotated-text ruby[data-glyph="龘"]').click();
    await page.waitForSelector('#glossaryDialog[open] .glossary-entry');
    assert.ok((await page.locator('#glossaryBody').innerText()).includes('龙腾飞'));
    assert.ok((await page.locator('#glossaryHeading ruby rt').innerText()) === 'dá');
    await page.screenshot({ path: path.join(SHOTS, '03-glossary.png') });
    await page.locator('#glossaryClose').click();
    await page.waitForFunction(() => !document.querySelector('#glossaryDialog').open);
    await page.locator('.annotated-text ruby[data-glyph="𠮷"]').click();
    await page.waitForSelector('#glossaryDialog[open] .glossary-entry');
    assert.ok((await page.locator('#glossaryBody').innerText()).includes('同“吉”'));
    assert.equal(await page.locator('#glossaryHeading ruby rt').innerText(), 'jí');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#glossaryDialog').open);
    assert.equal(await page.locator('#textInput').inputValue(), passage, 'Esc 关闭小笺时不应清空输入框');
    assert.equal(await page.locator('article.ai-card[data-result-kind="ai"]').count(), 1, 'Esc 关闭小笺时不应清除当前结果');
    passed.push('字词小笺：点击稀有字 ruby 查询成功，𠮷 正确显示 jí 与释义');

    // 全文注音切换，立即重绘并保存设置。
    await page.locator('[data-action="toggle-annotations"]').click();
    assert.deepEqual(await page.evaluate(() => window.__mock.calls.saved.at(-1)), { annotateAll: true });
    assert.equal(await page.locator('.annotated-text ruby').count(), passageAnnotation.hanCount);
    assert.equal(await page.locator('[data-action="toggle-annotations"]').getAttribute('aria-pressed'), 'true');
    await page.screenshot({ path: path.join(SHOTS, '04-all-annotations.png'), fullPage: true });
    await page.locator('[data-action="toggle-annotations"]').click();
    assert.equal(await page.locator('.annotated-text ruby').count(), 2);
    passed.push('全文注音开关：所有汉字即时显示 ruby，可恢复只标生僻字');

    // 复制 AI 回答与打开真实来源白名单在浏览器模拟桥中记录。
    await page.locator('[data-action="copy-ai"]').click();
    const copied = await page.evaluate(() => window.__mock.calls.copy.at(-1));
    assert.ok(copied.includes('## 一句话读懂') && copied.includes('照亮归途'));
    await page.locator('[data-action="copy-ai"]').click();
    await page.locator('#toast').filter({ hasText: 'AI 回答已复制' }).waitFor();
    passed.push('复制回答：传回完整 Markdown 原稿并提示成功');

    // 词典词条：结果态示例芯片已收起，直接在输入框查词。
    await page.locator('#textInput').fill('踌躇满志');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"]');
    assert.equal(await page.evaluate(() => window.__mock.calls.analyze.length), 2);
    assert.equal(await page.locator('.entry-card .source-badge').first().innerText(), '汉典 · 词典');
    const headword = await page.locator('.entry-card .headword ruby').evaluateAll((els) => els.map((e) => [e.childNodes[0].textContent, e.querySelector('rt') && e.querySelector('rt').textContent]));
    assert.deepEqual(headword, [['踌', 'chóu'], ['躇', 'chú'], ['满', 'mǎn'], ['志', 'zhì']]);
    const dictText = await page.locator('.entry-card').innerText();
    assert.ok(dictText.includes('成语详解') && dictText.includes('心满意足') && dictText.includes('近义词'));
    assert.ok(!dictText.includes('AI ·') && !dictText.includes('AI 补充正文'), '词典命中不应自动生成 AI 卡');
    assert.ok(dictText.includes('还想多懂一点？') && dictText.includes('让 AI 补充释义'), '词典卡底部应有手动补充 AI 的入口');
    assert.equal(await page.locator('#supplementCard').count(), 0);
    assert.equal(await page.evaluate(() => window.__mock.calls.explainWithAi.length), 0, '仅查词不应调用 AI');
    assert.equal(await page.locator('article.entry-card .primary-pinyin').innerText(), 'chóu chú mǎn zhì');
    assert.equal(await page.locator('article.entry-card .entry-pinyin-row .zhuyin').innerText(), 'ㄔㄡˊ ㄔㄨˊ ㄇㄢˇ ㄓˋ');
    const primaryReading = await page.evaluate(() => {
      const card = document.querySelector('article.entry-card');
      const modern = card.querySelector(':scope > .entry-sections > .entry-block');
      return { lines: modern.querySelectorAll('.reading-line').length, definitions: modern.querySelectorAll('.def-item').length, classicalLines: card.querySelectorAll('.classical-extra .reading-pinyin').length };
    });
    assert.deepEqual(primaryReading, { lines: 0, definitions: 1, classicalLines: 1 }, '主卡现代释义不重复主读音，同时保留释义正文与古汉语折叠读音');
    await page.screenshot({ path: path.join(SHOTS, '05-idiom.png') });
    await page.screenshot({ path: path.join(SHOTS, '05-idiom-full.png'), fullPage: true });
    passed.push('成语查词：踌躇满志直接显示汉典拼音、成语详解、出处、近反义词，未自动调用 AI，底部提供手动 AI 补充入口');

    // ===== v2.5：近义、反义与相关组词标签都可点击，自动把该词放进输入框并重新查词典 ===== //
    const tagInfo = await page.locator('article.entry-card .synonym-tag, article.entry-card .related-tag').evaluateAll((els) => els.map((e) => ({ tag: e.tagName, type: e.getAttribute('type'), action: e.dataset.action, word: e.dataset.word, text: e.textContent, title: e.title, aria: e.getAttribute('aria-label'), cls: e.className, disabled: e.disabled, cursor: getComputedStyle(e).cursor })));
    assert.equal(tagInfo.length, 29, '踌躇满志应展示 7 个近义词、2 个反义词与 20 个相关组词标签');
    assert.deepEqual(tagInfo.filter((t) => t.cls === 'synonym-tag').map((t) => t.word), ['怡然自得', '得意洋洋', '心满意足', '称心如意', '自鸣得意', '意得志满', '洋洋自得', '垂头丧气', '灰心丧气']);
    assert.equal(tagInfo.filter((t) => t.cls === 'related-tag').length, 20);
    assert.ok(tagInfo.every((t) => t.tag === 'BUTTON' && t.type === 'button' && t.action === 'lookup-word' && t.word === t.text && t.text.trim() === t.word && t.title === '查询「' + t.word + '」的释义' && t.aria === t.title && !t.disabled && t.cursor === 'pointer'), '所有标签应是带查询说明与指针提示的原生按钮：' + JSON.stringify(tagInfo));
    const queryCount = () => page.evaluate(() => window.__mock.calls.analyze.length);
    const lastQuery = () => page.evaluate(() => window.__mock.calls.analyze[window.__mock.calls.analyze.length - 1].raw);
    await page.evaluate(() => { window.__mock.oldTagCard = document.querySelector('article.entry-card'); });
    const countBeforeTagClick = await queryCount();
    await page.getByRole('button', { name: '查询「怡然自得」的释义', exact: true }).click();
    await page.waitForFunction(() => { const card = document.querySelector('article.entry-card'); const h = card && card.querySelector('.headword'); return card && card !== window.__mock.oldTagCard && h && Array.from(h.querySelectorAll('ruby')).map((e) => e.childNodes[0].textContent).join('') === '怡然自得'; });
    assert.equal(await page.locator('#textInput').inputValue(), '怡然自得', '点击近义词后输入框应自动改为该词');
    assert.equal(await lastQuery(), '怡然自得');
    assert.equal(await queryCount(), countBeforeTagClick + 1, '点击一次标签应只重新查询一次');
    assert.equal(await page.locator('article.entry-card .primary-pinyin').innerText(), 'yí rán zì dé');
    assert.match(await page.locator('article.entry-card').innerText(), /形容喜悦而满足的样子/, '近义词点击后应自动显示它自己的词典释义');
    await page.waitForFunction(() => !document.getElementById('toast').classList.contains('is-visible'));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOTS, '28-tag-synonym-result.png') });
    passed.push('v2.5 点击近义词：踌躇满志的近义词按钮「怡然自得」写入输入框并自动查到自己的拼音、释义；标签均为可访问原生按钮');

    await page.evaluate(() => { window.__mock.oldTagCard = document.querySelector('article.entry-card'); });
    await page.getByRole('button', { name: '查询「踌躇满志」的释义', exact: true }).click();
    await page.waitForFunction(() => { const card = document.querySelector('article.entry-card'); const h = card && card.querySelector('.headword'); return card && card !== window.__mock.oldTagCard && h && Array.from(h.querySelectorAll('ruby')).map((e) => e.childNodes[0].textContent).join('') === '踌躇满志' && !!card.querySelector('.synonym-row.opposite'); });
    assert.equal(await page.locator('#textInput').inputValue(), '踌躇满志');
    const oppositeTag = page.getByRole('button', { name: '查询「垂头丧气」的释义', exact: true });
    await oppositeTag.focus();
    await page.evaluate(() => { window.__mock.oldTagCard = document.querySelector('article.entry-card'); });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => { const card = document.querySelector('article.entry-card'); const h = card && card.querySelector('.headword'); return card && card !== window.__mock.oldTagCard && h && Array.from(h.querySelectorAll('ruby')).map((e) => e.childNodes[0].textContent).join('') === '垂头丧气'; });
    assert.equal(await page.locator('#textInput').inputValue(), '垂头丧气', '键盘激活反义词按钮后输入框应自动改为该词');
    assert.equal(await lastQuery(), '垂头丧气');
    assert.equal(await page.locator('article.entry-card .primary-pinyin').innerText(), 'chuí tóu sàng qì');
    assert.match(await page.locator('article.entry-card').innerText(), /低着头无精打彩的样子。形容受到挫折而沮丧/, '反义词点击后应自动显示它自己的词典释义');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOTS, '29-tag-antonym-result.png') });
    passed.push('v2.5 点击反义词：键盘激活「垂头丧气」同样自动重查并显示它自己的读音与释义');

    await page.locator('#textInput').fill('山');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && Array.from(h.querySelectorAll('ruby')).map((e) => e.childNodes[0].textContent).join('') === '山' && document.querySelectorAll('article.entry-card .block-related .related-tag').length === 36; });
    await page.evaluate(() => { window.__mock.oldTagCard = document.querySelector('article.entry-card'); });
    await page.getByRole('button', { name: '查询「山东」的释义', exact: true }).click();
    await page.waitForFunction(() => { const card = document.querySelector('article.entry-card'); const h = card && card.querySelector('.headword'); return card && card !== window.__mock.oldTagCard && h && Array.from(h.querySelectorAll('ruby')).map((e) => e.childNodes[0].textContent).join('') === '山东'; });
    assert.equal(await page.locator('#textInput').inputValue(), '山东', '点击相关组词后输入框应自动改为该词');
    assert.equal(await lastQuery(), '山东');
    assert.equal(await page.locator('article.entry-card .primary-pinyin').innerText(), 'shān dōng');
    assert.match(await page.locator('article.entry-card').innerText(), /中国东部沿海的省/, '相关组词点击后应自动显示它自己的词典释义');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOTS, '30-tag-related-result.png') });
    passed.push('v2.5 点击相关组词：山字条目中点击「山东」自动重查并显示山东的读音与释义');

    // 多音字 + 萌典折叠区。
    await page.locator('#textInput').fill('龘');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && h.querySelectorAll('ruby').length === 1 && h.querySelector('ruby').childNodes[0].textContent === '龘'; });
    await page.locator('#textInput').fill('一败涂地');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const rs = document.querySelectorAll('article.entry-card .headword ruby'); return rs.length === 4 && Array.from(rs).map((e) => e.childNodes[0].textContent).join('') === '一败涂地'; });
    await page.waitForSelector('article.entry-card .other-dict');
    const entryText = await page.locator('article.entry-card').innerText();
    const idiomHead = await page.locator('article.entry-card .headword ruby').evaluateAll((els) => els.map((e) => e.childNodes[0].textContent).join(''));
    assert.equal(idiomHead, '一败涂地');
    assert.equal(await page.locator('article.entry-card .primary-pinyin').innerText(), 'yī bài tú dì');
    assert.ok(entryText.includes('萌典也有收录'));
    await page.locator('article.entry-card .other-dict > summary').click();
    assert.equal(await page.locator('article.entry-card .other-dict').getAttribute('open'), '');
    const secondaryLines = await page.locator('article.entry-card .other-dict .entry-sections > .entry-block').first().locator('.reading-pinyin').allInnerTexts();
    assert.deepEqual(secondaryLines, ['yī bài tú dì'], '另一部词典折叠区仍标出自己的读音，避免主卡隐藏后丢失读音信息');
    await page.screenshot({ path: path.join(SHOTS, '06-secondary-expanded.png'), fullPage: true });
    passed.push('双词典：一败涂地汉典主卡可展开萌典补充释义');

    // 多音词：只省略与页首重复的第一组，后续读音仍保留。
    await page.locator('#textInput').fill('多音渲染测试');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && Array.from(h.querySelectorAll('ruby')).map((e) => e.childNodes[0].textContent).join('') === '行行' && h.querySelectorAll('ruby').length === 2; });
    const polyphonic = await page.evaluate(() => {
      const card = document.querySelector('article.entry-card');
      const modern = card.querySelector(':scope > .entry-sections > .entry-block');
      return {
        ruby: Array.from(card.querySelectorAll('.headword ruby rt')).map((e) => e.textContent),
        pinyin: card.querySelector('.primary-pinyin').textContent,
        zhuyin: card.querySelector('.entry-pinyin-row .zhuyin').textContent,
        count: card.querySelector('.reading-count').textContent,
        lines: Array.from(modern.querySelectorAll('.reading-line')).map((line) => [line.querySelector('.reading-pinyin').textContent, line.querySelector('.reading-zhuyin').textContent]),
        definitions: modern.querySelectorAll('.def-item').length
      };
    });
    assert.deepEqual(polyphonic, { ruby: ['xíng', 'háng'], pinyin: 'xíng háng', zhuyin: 'ㄒㄧㄥˊ ㄏㄤˊ', count: '共 2 个读音', lines: [['háng xíng', 'ㄏㄤˊ ㄒㄧㄥˊ']], definitions: 4 }, '多音词首读音已在页首展示，第二读音仍显示；两组释义都保留');
    passed.push('注音去重：主卡现代释义不再重复页首主读音，保留词头 ruby、拼音/注音行、多读音后续标注、古汉语及另一部词典读音');

    // AI 兜底解释词典外新词。
    await page.locator('#textInput').fill('赛博孟德尔');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    const aiText = await page.locator('article.ai-card').innerText();
    assert.ok(aiText.includes('AI 释义 · 赛博孟德尔') && aiText.includes('汉典与萌典暂未收录'));
    assert.ok(aiText.includes('并非学术术语') && aiText.includes('仅供参考'));
    await page.screenshot({ path: path.join(SHOTS, '07-ai-fallback.png'), fullPage: true });
    passed.push('AI 兜底：词典外词语标注“暂未收录”，输出语境解释与不确定性提醒');

    // ===== v2：首屏见释义、汉典修复后的『练习』、三个展示开关与单字相关组词 ===== //
    const analyzeCount = () => page.evaluate(() => window.__mock.calls.analyze.length);
    await page.locator('#textInput').fill('练习');
    const beforePractice = await analyzeCount();
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"] .block-english');
    assert.equal(await analyzeCount(), beforePractice + 1);
    const practiceHead = await page.locator('article.entry-card .headword ruby').evaluateAll((els) => els.map((e) => e.childNodes[0].textContent).join(''));
    assert.equal(practiceHead, '练习');
    assert.equal(await page.evaluate(() => document.body.classList.contains('has-result')), true);
    const layout = await page.evaluate(() => {
      const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width), height: Math.round(b.height) }; };
      return { viewport: innerHeight, viewportWidth: innerWidth, scrollY, composer: box('.composer'), topbar: box('.topbar'), settingsHidden: document.querySelector('#settingsBtn').hidden, followupVisible: !document.querySelector('#followupBtn').hidden, analyze: box('#analyzeBtn'), textarea: box('#textInput'), firstDef: box('article.entry-card .def-text'), firstBlock: box('article.entry-card .entry-sections .entry-block') };
    });
    assert.equal(layout.scrollY, 0, '搜索后应回到页面顶部');
    assert.ok(layout.composer.height <= 72, '结果态输入区应收成单行，当前高度 ' + layout.composer.height);
    assert.equal(layout.topbar, null, '顶部品牌栏已移除');
    assert.equal(layout.settingsHidden, true, '搜索出结果后应隐藏设置按钮');
    assert.equal(layout.followupVisible, true, '有释义结果后应显示进一步问 AI 入口');
    assert.ok(layout.analyze.right <= layout.viewportWidth - 8, '解读按钮应留在视口内：' + JSON.stringify(layout));
    assert.ok(layout.firstDef && layout.firstDef.top >= 0 && layout.firstDef.bottom <= layout.viewport, '首屏应直接露出释义：' + JSON.stringify(layout));
    assert.ok(layout.firstDef.top < layout.viewport * 0.6, '释义不应被挤到首屏下半截才出现：' + JSON.stringify(layout));
    const practiceText = await page.locator('article.entry-card').innerText();
    // 词头是带注音的 ruby，innerText 会把拼音夹在字间（练liàn习xí），所以正文断言看释义文字。
    assert.ok(practiceText.includes('词语释义') && practiceText.includes('为了获得熟练技巧而经常进行某种动作'), '应正常显示练习的词典释义：' + practiceText.slice(0, 600));
    assert.ok(practiceText.includes('近义词') && practiceText.includes('学习') && practiceText.includes('操练'), '近反义词应展示');
    assert.ok(practiceText.includes('英语') && practiceText.includes('to practice, exercise, drill'), '英语译文应展示');
    assert.ok(practiceText.includes('相关组词') && practiceText.includes('「练」组词') && practiceText.includes('「习」组词') && practiceText.includes('练笔') && practiceText.includes('习惯'), '相关组词应展示');
    assert.equal(await page.locator('article.entry-card .block-english .english-trans').count(), 1);
    assert.deepEqual(await page.locator('article.entry-card .block-related .related-label').allInnerTexts(), ['「练」组词', '「习」组词']);
    assert.equal(await page.locator('article.entry-card .block-related .related-tag').count(), 18);
    assert.equal(await page.locator('article.entry-card .synonyms').count(), 1);
    const practiceSectionOrder = await page.evaluate(() => Array.from(document.querySelector('article.entry-card .entry-sections').children).map((el) => el.className));
    assert.ok(practiceSectionOrder.indexOf('synonyms') >= 0 && practiceSectionOrder.indexOf('synonyms') < practiceSectionOrder.indexOf('entry-block block-related') && practiceSectionOrder.indexOf('entry-block block-related') < practiceSectionOrder.indexOf('entry-block block-english'), '词典英语应统一排在近反义词和相关组词之后：' + JSON.stringify(practiceSectionOrder));
    const defEnglish = await page.evaluate(() => ({ defs: Array.from(document.querySelectorAll('article.entry-card .def-item')).map((el) => el.innerText), senses: Array.from(document.querySelectorAll('article.entry-card .english-sense')).map((el) => el.innerText) }));
    assert.equal(defEnglish.defs.some((t) => /practice|practise/i.test(t)), false, '逐义项英文不应留在释义行中：' + JSON.stringify(defEnglish.defs));
    assert.ok(defEnglish.senses.some((t) => t.includes('practice;practise')), '逐义项英文对应应合并展示在末尾英语节：' + JSON.stringify(defEnglish.senses));
    const dictionaryEntry = await page.evaluate(() => {
      const card = document.querySelector('article.entry-card');
      const box = card.querySelector('.dictionary-ai-entry');
      const btn = box && box.querySelector('[data-action="explain-with-ai"]');
      return { isLast: !!box && card.lastElementChild === box, afterSourceFoot: !!box && box.previousElementSibling.classList.contains('entry-source-foot'), label: btn && btn.textContent, enabled: !!btn && !btn.disabled };
    });
    assert.deepEqual(dictionaryEntry, { isLast: true, afterSourceFoot: true, label: '让 AI 补充释义', enabled: true }, '词典卡最底部应有可点击的手动 AI 补充入口');
    await page.waitForTimeout(500); // 等卡片入场动效结束再截图，避免半透明帧
    await page.screenshot({ path: path.join(SHOTS, '13-practice-top.png') });
    await page.screenshot({ path: path.join(SHOTS, '14-practice-full.png'), fullPage: true });
    passed.push('v2 首屏与汉典修复：无顶部品牌栏，搜索『练习』成功显示释义，输入区收成单行，设置位于输入区操作栏，首屏直接露出释义');
    passed.push('v2 展示内容：练习同时显示近义词、英语译文与两个字的相关组词');

    // ===== v2.1：公共词典命中后，结果底部可显式点击让 AI 补充释义 ===== //
    const cta = page.locator('.dictionary-ai-entry [data-action="explain-with-ai"]');
    const beforeSupplement = await page.evaluate(() => ({ analyze: window.__mock.calls.analyze.length, lookups: window.__mock.calls.lookups.length, explain: window.__mock.calls.explainWithAi.length }));
    await cta.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS, '18-dictionary-ai-entry.png') });
    await page.evaluate(() => { window.__mock.chunkDelay = 55; });
    await cta.click();
    await page.waitForSelector('#supplementCard');
    const pendingSupplement = await page.evaluate(() => ({
      cta: document.querySelector('.dictionary-ai-entry [data-action="explain-with-ai"]').textContent,
      ctaDisabled: document.querySelector('.dictionary-ai-entry [data-action="explain-with-ai"]').disabled,
      btnLabel: document.querySelector('#analyzeBtn .btn-label').textContent,
      analyzeDisabled: document.querySelector('#analyzeBtn').disabled,
      dictCards: document.querySelectorAll('article.entry-card').length,
      hasCancel: !!document.querySelector('#supplementCard [data-action="cancel"]'),
      state: document.querySelector('#supplementCard').dataset.state
    }));
    assert.deepEqual(pendingSupplement, { cta: 'AI 释义中…', ctaDisabled: true, btnLabel: '补充中…', analyzeDisabled: true, dictCards: 1, hasCancel: true, state: 'loading' }, '补充开始时应保留词典、禁用重复入口并显示停止按钮');
    await page.waitForSelector('#supplementCard #supplementAiBody .stream-cursor');
    assert.ok((await page.locator('#supplementAiBody').innerText()).length > 0, '补充回答应流式写入独立的 AI 卡');
    await page.waitForSelector('#supplementCard[data-result-kind="ai-supplement"][data-state="done"]');
    assert.equal(await page.locator('article.entry-card').count(), 1, 'AI 补充完成后原词典卡仍保留');
    const resultOrder = await page.evaluate(() => Array.from(document.querySelector('#resultRoot').children).map((el) => ({ tag: el.tagName, kind: el.dataset.resultKind, id: el.id })));
    assert.deepEqual(resultOrder, [{ tag: 'ARTICLE', kind: 'dictionary', id: '' }, { tag: 'ARTICLE', kind: 'ai-supplement', id: 'supplementCard' }], 'AI 补充应追加在词典卡下方');
    const supplementText = await page.locator('#supplementCard').innerText();
    assert.ok(supplementText.includes('AI · 补充释义') && supplementText.includes('AI 释义 · 练习') && supplementText.includes('公共词典已收录'), '补充卡应和词典卡明确区分：' + supplementText.slice(0, 400));
    assert.ok(supplementText.includes('补充用法') && supplementText.includes('每天练习半小时口语') && supplementText.includes('语境与搭配'), '应显示流式收束后的完整 Markdown 补充回答');
    assert.ok(supplementText.includes('模型 · deepseek-v3'), '补充卡应显示所用模型');
    const practiceStillThere = await page.locator('article.entry-card').innerText();
    assert.ok(practiceStillThere.includes('为了获得熟练技巧而经常进行某种动作') && practiceStillThere.includes('英语') && practiceStillThere.includes('相关组词'), '补充 AI 后词典释义和展示偏好都不应丢失');
    assert.equal(await cta.innerText(), '重新请 AI 释义');
    assert.equal(await cta.isEnabled(), true);
    assert.equal(await page.locator('#analyzeBtn .btn-label').innerText(), '读懂它');
    assert.equal(await page.locator('#analyzeBtn').isEnabled(), true);
    const afterSupplement = await page.evaluate(() => ({ analyze: window.__mock.calls.analyze.length, lookups: window.__mock.calls.lookups.length, explain: window.__mock.calls.explainWithAi.slice() }));
    assert.equal(afterSupplement.analyze, beforeSupplement.analyze, '点击补充 AI 不应重新发起查词');
    assert.equal(afterSupplement.lookups, beforeSupplement.lookups, '点击补充 AI 不应重新查公共词典');
    assert.equal(afterSupplement.explain.length, beforeSupplement.explain + 1);
    assert.equal(afterSupplement.explain.at(-1).raw, '练习');
    assert.equal(afterSupplement.explain.at(-1).aiEnabled, true);
    await page.locator('#supplementCard [data-action="copy-supplement-ai"]').click();
    const copiedSupplement = await page.evaluate(() => window.__mock.calls.copy.at(-1));
    assert.ok(copiedSupplement.includes('## 补充用法') && copiedSupplement.includes('每天练习半小时口语'), '应可单独复制 AI 补充回答');
    await page.locator('#toast').filter({ hasText: 'AI 回答已复制' }).waitFor();
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '19-dictionary-ai-supplement.png') });
    await page.screenshot({ path: path.join(SHOTS, '19-dictionary-ai-supplement-full.png'), fullPage: true });
    passed.push('v2.1 手动 AI 补充：词典底部的入口可点击，保留词典并追加独立 AI 卡，流式完成后可复制，不重新查词典');

    // 补充流式过程中取消：只移除 AI 补充卡，恢复词典卡与底部入口，迟到分片不得回写。
    await page.evaluate(() => { window.__mock.slow = true; });
    const beforeSupplementCancel = await page.evaluate(() => window.__mock.calls.cancelled.length);
    await cta.click();
    await page.waitForSelector('#supplementCard #supplementAiBody .stream-cursor');
    await page.locator('#supplementCard [data-action="cancel"]').click();
    await page.waitForFunction(() => !document.querySelector('#supplementCard') && !!document.querySelector('article.entry-card'));
    assert.equal(await page.locator('article.entry-card').count(), 1);
    assert.equal(await cta.innerText(), '让 AI 补充释义');
    assert.equal(await cta.isEnabled(), true);
    assert.equal(await page.locator('#analyzeBtn .btn-label').innerText(), '读懂它');
    assert.ok((await page.locator('#toast').innerText()).includes('已停止 AI 释义'));
    assert.equal(await page.evaluate(() => window.__mock.calls.cancelled.length), beforeSupplementCancel + 1);
    await page.waitForTimeout(650);
    assert.equal(await page.locator('#supplementCard').count(), 0, '取消后的迟到分片不应重新生成补充卡');
    assert.equal(await cta.innerText(), '让 AI 补充释义');
    await page.evaluate(() => { window.__mock.slow = false; window.__mock.chunkDelay = 14; });
    passed.push('v2.1 停止 AI 补充：保留词典卡，独立补充卡消失，入口和主按钮复位，迟到分片不会回写');

    // 补充失败时可从错误卡重试；成功后入口状态同步恢复。
    await page.evaluate(() => { window.__mock.failSupplement = true; });
    await cta.click();
    await page.waitForSelector('#supplementCard[data-result-kind="ai-supplement-error"]');
    assert.equal(await page.locator('article.entry-card').count(), 1, '补充失败仍可查看词典释义');
    const supplementError = await page.locator('#supplementCard').innerText();
    assert.ok(supplementError.includes('AI 没能补充释义') && supplementError.includes('词典释义仍可查看'));
    assert.equal(await page.locator('#supplementCard [data-action="open-settings"]').count(), 1);
    assert.equal(await cta.innerText(), '再请 AI 释义');
    await page.locator('#supplementCard [data-action="explain-with-ai"]').click();
    await page.waitForSelector('#supplementCard[data-result-kind="ai-supplement"][data-state="done"]');
    assert.equal(await cta.innerText(), '重新请 AI 释义');
    assert.ok((await page.locator('#supplementCard').innerText()).includes('每天练习半小时口语'));
    passed.push('v2.1 AI 补充失败：错误卡提供重试与检查设置，重试成功且词典始终保留');

    // v2.3 设置按钮只在欢迎态出现：要修改展示项，先清空当前结果回到欢迎态。
    await page.locator('#clearBtn').click();
    await page.waitForSelector('.welcome-card');
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '清空回欢迎态后应重新显示设置按钮');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), true, '欢迎态不显示进一步问 AI');
    assert.equal(await page.locator('#supplementCard').count(), 0, '清空后旧补充卡应清掉');
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    await page.waitForTimeout(250);

    // 设置里关掉三项展示：保存后先回到欢迎态；再搜索时新结果只显示基础释义，复制文本同步隐藏。
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    assert.equal(await page.locator('#settingSynonyms').isChecked(), true);
    assert.equal(await page.locator('#settingEnglish').isChecked(), true);
    assert.equal(await page.locator('#settingRelated').isChecked(), true);
    await page.waitForTimeout(450); // 等设置弹窗入场动效结束
    // 七个设置项变多后，弹窗头尾必须留在可见区域，中间内容区自己滚动。
    const modal = await page.evaluate(() => {
      const d = document.querySelector('#settingsDialog');
      const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
      const body = d.querySelector('.modal-body');
      const b = box(body);
      return { viewport: { width: innerWidth, height: innerHeight }, dialog: box(d), head: box(d.querySelector('.modal-head')), body: { ...b, scrollHeight: body.scrollHeight, clientHeight: body.clientHeight, scrollTop: body.scrollTop }, foot: box(d.querySelector('.modal-foot')), save: box(d.querySelector('#settingsSave')), cancel: box(d.querySelector('#settingsCancel')) };
    });
    for (const [name, rect] of [['保存按钮', modal.save], ['取消按钮', modal.cancel], ['弹窗底部', modal.foot]]) {
      assert.ok(rect.top >= modal.viewport.height * 0 && rect.bottom <= modal.viewport.height, name + '不应超出视口：' + JSON.stringify(modal));
      assert.ok(rect.top >= modal.dialog.top - 1 && rect.bottom <= modal.dialog.bottom + 1, name + '应完整落在弹窗内：' + JSON.stringify(modal));
    }
    assert.ok(modal.head.bottom <= modal.body.top + 1 && modal.body.bottom <= modal.foot.top + 1, '头、可滚动内容区、底部应各占其位且不重叠：' + JSON.stringify(modal));
    assert.ok(modal.body.clientHeight > 100, '设置内容区应保留可用的滚动高度：' + JSON.stringify(modal));
    assert.ok(modal.body.scrollHeight > modal.body.clientHeight, '七个设置项在 1000×780 下应超出内容区并可滚动：' + JSON.stringify(modal));
    await page.screenshot({ path: path.join(SHOTS, '15-settings-display.png') });
    const scrolled = await page.evaluate(() => {
      const d = document.querySelector('#settingsDialog');
      const body = d.querySelector('.modal-body');
      body.scrollTop = body.scrollHeight;
      const r = body.getBoundingClientRect();
      const note = d.querySelector('.privacy-note').getBoundingClientRect();
      const all = d.querySelector('#settingAll').getBoundingClientRect();
      const save = d.querySelector('#settingsSave').getBoundingClientRect();
      return { scrollTop: body.scrollTop, maxScroll: body.scrollHeight - body.clientHeight, bodyTop: r.top, bodyBottom: r.bottom, noteTop: note.top, noteBottom: note.bottom, allTop: all.top, allBottom: all.bottom, saveTop: save.top, saveBottom: save.bottom };
    });
    assert.ok(scrolled.scrollTop > 0 && scrolled.scrollTop <= scrolled.maxScroll, '设置内容区应能滚到底部：' + JSON.stringify(scrolled));
    assert.ok(scrolled.allTop >= scrolled.bodyTop - 1 && scrolled.allBottom <= scrolled.bodyBottom + 1, '滚到底部应看到「全文都加上拼音」：' + JSON.stringify(scrolled));
    assert.ok(scrolled.noteTop >= scrolled.bodyTop - 1 && scrolled.noteBottom <= scrolled.bodyBottom + 1, '滚到底部应看到隐私说明：' + JSON.stringify(scrolled));
    assert.ok(scrolled.saveTop >= scrolled.bodyBottom - 1 && scrolled.saveBottom <= 780, '滚动内容时保存按钮应仍固定在可见底部：' + JSON.stringify(scrolled));
    await page.evaluate(() => { const body = document.querySelector('#settingsDialog .modal-body'); body.scrollTop = 0; });
    await page.waitForTimeout(120);
    assert.equal(await page.locator('#settingsSave').isVisible(), true, '回到内容顶部后保存按钮仍可见');
    await page.locator('#settingSynonyms').uncheck();
    await page.locator('#settingEnglish').uncheck();
    await page.locator('#settingRelated').uncheck();
    const beforeToggleSave = await analyzeCount();
    await page.locator('#settingsSave').click();
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    assert.deepEqual(await page.evaluate(() => window.__mock.calls.saved.at(-1)), { aiEnabled: true, model: '', deepThinking: false, semanticPinyin: false, annotateAll: false, showSynonyms: false, showEnglish: false, showRelated: false });
    assert.equal(await analyzeCount(), beforeToggleSave, '在欢迎态保存设置不应自行发起查询');
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '保存后仍处于欢迎态，设置按钮可见');
    assert.equal(await page.locator('article.entry-card').count(), 0, '清空后旧结果不应重新出现');
    await page.locator('#textInput').fill('练习');
    const beforeMinimal = await analyzeCount();
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"] .dictionary-ai-entry');
    assert.equal(await analyzeCount(), beforeMinimal + 1);
    assert.equal(await page.locator('#settingsBtn').evaluate((el) => el.hidden), true, '新结果出现后设置按钮应再次隐藏');
    assert.equal(await page.locator('article.entry-card .block-english').count(), 0);
    assert.equal(await page.locator('article.entry-card .block-related').count(), 0);
    assert.equal(await page.locator('article.entry-card .synonyms').count(), 0);
    const hiddenText = await page.locator('article.entry-card').innerText();
    assert.ok(hiddenText.includes('词语释义') && hiddenText.includes('为了获得熟练技巧'), '基础释义不能被开关隐藏');
    assert.ok(!hiddenText.includes('英语') && !hiddenText.includes('相关组词') && !hiddenText.includes('近义词'), '关闭后不应留下空标题或内容：' + hiddenText.slice(0, 400));
    assert.equal(await page.locator('article.entry-card .def-text').first().isVisible(), true);
    await page.locator('[data-action="copy-entry"]').click();
    const copiedHidden = await page.evaluate(() => window.__mock.calls.copy.at(-1));
    assert.ok(copiedHidden.includes('练习') && copiedHidden.includes('来源：汉典'));
    assert.ok(!copiedHidden.includes('英语') && !copiedHidden.includes('相关组词') && !copiedHidden.includes('近义词'), '复制的纯文本应跟随开关');
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    await page.waitForTimeout(250); // 等 toast 淡出，截出干净的纯词典状态
    await page.screenshot({ path: path.join(SHOTS, '16-practice-minimal.png'), fullPage: true });
    passed.push('v2 展示开关（关）：回到欢迎态保存后，新查询只显示基础释义，三个附加块和复制文本中的对应内容都隐藏');

    // 恢复三项展示：同样在欢迎态打开设置，保存后再查一次即可看到完整内容。
    await page.locator('#clearBtn').click();
    await page.waitForSelector('.welcome-card');
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    assert.equal(await page.locator('#settingSynonyms').isChecked(), false);
    await page.locator('#settingSynonyms').check();
    await page.locator('#settingEnglish').check();
    await page.locator('#settingRelated').check();
    await page.locator('#settingsSave').click();
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    assert.deepEqual(await page.evaluate(() => window.__mock.calls.saved.at(-1)), { aiEnabled: true, model: '', deepThinking: false, semanticPinyin: false, annotateAll: false, showSynonyms: true, showEnglish: true, showRelated: true });
    await page.locator('#textInput').fill('练习');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"] .block-english');
    assert.equal(await page.locator('article.entry-card .block-english').count(), 1);
    assert.equal(await page.locator('article.entry-card .block-related').count(), 1);
    assert.equal(await page.locator('article.entry-card .synonyms').count(), 1);
    assert.equal(await page.locator('article.entry-card .block-related .related-tag').count(), 18);
    await page.locator('[data-action="copy-entry"]').click();
    const copiedRestored = await page.evaluate(() => window.__mock.calls.copy.at(-1));
    assert.ok(copiedRestored.includes('英语') && copiedRestored.includes('相关组词') && copiedRestored.includes('近义词'));
    const restoredPlain = copiedRestored.indexOf('近义词'), restoredRelated = copiedRestored.indexOf('相关组词'), restoredEnglish = copiedRestored.indexOf('英语');
    assert.ok(restoredPlain >= 0 && restoredPlain < restoredRelated && restoredRelated < restoredEnglish, '复制文本中英语也应排在近反义词和相关组词之后：\n' + copiedRestored);
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    passed.push('v2 展示开关（开）：重新勾选保存并查询后三块内容恢复，英语在复制文本中同样排最后');

    // 单字『山』：展示汉典三组相关组词；没有英语数据的单字不硬造英语块。
    await page.locator('#textInput').fill('山');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && h.querySelectorAll('ruby').length === 1 && h.querySelector('ruby').childNodes[0].textContent === '山'; });
    await page.waitForSelector('article.entry-card .block-related');
    assert.equal(await page.locator('#supplementCard').count(), 0, '查询新词时不应沿用上一个词的 AI 补充卡');
    assert.equal(await page.locator('article.entry-card .block-english').count(), 0, '单字没有英语数据时不应出现英语块');
    assert.equal(await page.locator('article.entry-card .synonyms').count(), 0, '单字没有近反义词数据时不应出现近反义词块');
    assert.deepEqual(await page.locator('article.entry-card .block-related .related-label').allInnerTexts(), ['山开头', '山结尾', '山中间']);
    const shanText = await page.locator('article.entry-card').innerText();
    for (const w of ['山东', '火山', '火山口']) assert.ok(shanText.includes(w), '山的组词应包含 ' + w);
    assert.equal(await page.locator('article.entry-card .block-related .related-group').count(), 3);
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '17-shan-related.png'), fullPage: true });
    passed.push('v2 单字相关组词：『山』展示开头/结尾/中间三组；无英语和近反义词数据时不占位置');

    // 设置：只在欢迎态打开；AI 自动兜底只管自动调用，关闭后模型和深度思考仍可调，并在新查询后用于手动补充。
    await page.locator('#clearBtn').click();
    await page.waitForSelector('.welcome-card');
    assert.equal(await page.locator('#settingsBtn').isVisible(), true);
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    assert.equal(await page.locator('#modelSelect option').count(), 3);
    assert.equal(await page.locator('#settingAi').isChecked(), true);
    await page.locator('#settingAi').uncheck();
    assert.equal(await page.locator('#modelSelect').isEnabled(), true, '关闭自动兜底后模型仍应可调');
    assert.equal(await page.locator('#settingDeep').isEnabled(), true, '关闭自动兜底后深度思考仍应可调');
    assert.equal(await page.locator('#modelRow').getAttribute('aria-disabled'), 'false');
    assert.equal(await page.locator('#deepRow').getAttribute('aria-disabled'), 'false');
    await page.locator('#modelSelect').selectOption('qwen-max');
    await page.locator('#settingDeep').check();
    await page.evaluate(() => { const body = document.querySelector('#settingsDialog .modal-body'); body.scrollTop = 0; });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOTS, '08-settings.png') });
    await page.locator('#settingsSave').click();
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    assert.deepEqual(await page.evaluate(() => window.__mock.calls.saved.at(-1)), { aiEnabled: false, model: 'qwen-max', deepThinking: true, semanticPinyin: false, annotateAll: false, showSynonyms: true, showEnglish: true, showRelated: true });
    assert.ok((await page.locator('#toast').innerText()).includes('设置已保存'));
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '保存设置回到欢迎态后设置入口可见');
    assert.equal(await page.locator('article.entry-card').count(), 0, '保存设置本身不应触发查询');
    passed.push('设置弹窗：模型与深度思考不再受自动兜底开关禁用，关闭兜底时仍可保存模型选择');

    // 自动兜底关闭，只影响未收录时的自动调用；重新查词后词典底部仍可手动补充，并带着新模型设置。
    await page.locator('#textInput').fill('山');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && h.querySelectorAll('ruby').length === 1 && h.querySelector('ruby').childNodes[0].textContent === '山'; });
    assert.equal(await page.locator('#settingsBtn').evaluate((el) => el.hidden), true, '新查询出结果后设置按钮保持隐藏');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), false, '词典结果可进一步问 AI');
    const beforeManualWhenAutoOff = await page.evaluate(() => window.__mock.calls.explainWithAi.length);
    assert.equal(await page.locator('.dictionary-ai-entry [data-action="explain-with-ai"]').innerText(), '让 AI 补充释义');
    await page.locator('.dictionary-ai-entry [data-action="explain-with-ai"]').click();
    await page.waitForSelector('#supplementCard[data-result-kind="ai-supplement"][data-state="done"]');
    const manualOffCall = await page.evaluate(() => ({ count: window.__mock.calls.explainWithAi.length, last: window.__mock.calls.explainWithAi.at(-1), settings: { aiEnabled: window.__mock.settings.aiEnabled, model: window.__mock.settings.model, deepThinking: window.__mock.settings.deepThinking } }));
    assert.equal(manualOffCall.count, beforeManualWhenAutoOff + 1);
    assert.equal(manualOffCall.last.raw, '山');
    assert.deepEqual({ aiEnabled: manualOffCall.last.aiEnabled, model: manualOffCall.last.model, deepThinking: manualOffCall.last.deepThinking }, { aiEnabled: false, model: 'qwen-max', deepThinking: true }, '手动补充应沿用刚保存的模型/深度设置，且不被自动兜底关闭拦截');
    assert.deepEqual(manualOffCall.settings, { aiEnabled: false, model: 'qwen-max', deepThinking: true }, '手动补充不应擅自把自动兜底开关改回开启');
    const manualOffText = await page.locator('#supplementCard').innerText();
    assert.ok(manualOffText.includes('AI 释义 · 山') && manualOffText.includes('模型 · qwen-max') && manualOffText.includes('这是模拟 AI 补充释义。'), '手动补充应显示为所选模型返回的独立答案：' + manualOffText.slice(0, 400));
    assert.equal(await page.locator('article.entry-card .headword').innerText().then((s) => s.replace(/\s/g, '')), '山shān');
    assert.equal(await page.locator('article.entry-card .block-related .related-group').count(), 3, '手动补充不应破坏原单字组词');
    assert.equal(await page.locator('.dictionary-ai-entry [data-action="explain-with-ai"]').innerText(), '重新请 AI 释义');
    passed.push('v2.1 关闭自动兜底仍可手动补充：词典底部点击照常调用 AI，沿用所选模型与深度思考，词典内容保留');

    // 关闭自动兜底时，未收录词仍走 needs-ai，不偷偷请求 AI；一键开启后可重试。
    // 先清空结果回欢迎态，再输入一个尚未查询的草稿并打开设置；Esc 只关闭弹窗，不丢草稿。
    await page.locator('#clearBtn').click();
    await page.waitForSelector('.welcome-card');
    await page.locator('#textInput').fill('山');
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    assert.equal(await page.locator('#settingAi').isChecked(), false);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    assert.equal(await page.locator('#textInput').inputValue(), '山', 'Esc 关闭设置时不应清空输入草稿');
    assert.equal(await page.locator('.welcome-card').count(), 1, '仅关闭设置弹窗时仍停留在欢迎态');
    assert.equal(await page.locator('article.entry-card').count(), 0);
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '关闭弹窗后欢迎态设置按钮可见');
    await page.locator('#textInput').fill('赛博孟德尔');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.needs-card');
    assert.equal(await page.locator('#supplementCard').count(), 0, '清空后的新查询不应残留补充卡');
    assert.equal(await page.locator('.dictionary-ai-entry').count(), 0, '未收录词不应显示词典补充入口');
    const needs = await page.locator('article.needs-card').innerText();
    assert.ok(needs.includes('词典里没翻到，问问 AI 吧') && needs.includes('开启 AI 并解读'));
    await page.screenshot({ path: path.join(SHOTS, '09-needs-ai.png') });
    await page.locator('[data-action="enable-ai-retry"]').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    const afterEnableAi = await page.evaluate(() => ({ aiEnabled: window.__mock.settings.aiEnabled, model: window.__mock.settings.model, deepThinking: window.__mock.settings.deepThinking }));
    assert.deepEqual(afterEnableAi, { aiEnabled: true, model: 'qwen-max', deepThinking: true }, '一键开启只打开自动兜底，应保留已选模型与深度设置');
    assert.ok((await page.locator('article.ai-card .answer-model').innerText()).includes('qwen-max'));
    passed.push('AI 关闭态：未收录词明确提示并保留一键开启重试，开启后沿用 qwen-max 得到 AI 释义');

    // 中文输入法组合期间按 Enter 不应误提交；Shift+Enter 保留换行。
    await page.locator('#clearBtn').click();
    assert.equal(await page.locator('#textInput').inputValue(), '');
    assert.equal(await page.locator('.welcome-card').count(), 1);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput', '清空复位后应重新聚焦输入框');
    const before = await page.evaluate(() => window.__mock.calls.analyze.length);
    await page.locator('#textInput').fill('银行');
    await page.locator('#textInput').dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => window.__mock.calls.analyze.length), before);
    await page.locator('#textInput').press('Shift+Enter');
    assert.ok((await page.locator('#textInput').inputValue()).includes('\n'));
    assert.equal(await page.evaluate(() => window.__mock.calls.analyze.length), before);
    passed.push('键盘边界：清空复位；IME 组合回车不误提交；Shift+Enter 换行');

    // 取消流式解读：后续增量不再更新界面，按钮与输入区恢复。
    await page.locator('#textInput').fill('晚风吹散了白日的燥热，巷口的灯一盏盏亮起来。');
    await page.evaluate(() => { window.__mock.slow = true; });
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('#streamingCard');
    await page.waitForSelector('#streamingCard .stream-cursor');
    assert.ok((await page.locator('#streamingCard .markdown-body').innerText()).length > 0, '流式内容应逐步落笔');
    assert.equal(await page.locator('#analyzeBtn').isDisabled(), true);
    await page.locator('#streamingCard [data-action="cancel"]').click();
    await page.waitForSelector('.welcome-card');
    assert.equal(await page.locator('#analyzeBtn').isEnabled(), true);
    assert.equal(await page.evaluate(() => window.__mock.calls.cancelled.length > 0), true);
    const cancelledAt = await page.evaluate(() => window.__mock.calls.cancelled.length);
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#streamingCard').count(), 0);
    assert.equal(await page.locator('.welcome-card').count(), 1);
    assert.equal(await page.evaluate(() => window.__mock.calls.cancelled.length), cancelledAt);
    await page.evaluate(() => { window.__mock.slow = false; });
    passed.push('取消：流式中止、忙碌态复位、过期分片不会重新绘制结果');

    // 失败卡片与重试。
    await page.locator('#textInput').fill('制造一次异常');
    await page.evaluate(() => { window.__mock.calls.failOnce = true; const orig = window.zcj.analyze; window.__mock._orig = orig; window.zcj.analyze = async () => { throw new Error('network down'); }; });
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.error-card');
    assert.ok((await page.locator('article.error-card').innerText()).includes('再试一次'));
    await page.screenshot({ path: path.join(SHOTS, '10-error.png') });
    await page.evaluate(() => { window.zcj.analyze = window.__mock._orig; });
    await page.locator('[data-action="retry"]').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    passed.push('异常：明确显示错误卡，修复后点击重试成功');

    // Esc 快捷清空：无论焦点在输入框还是别处，都清掉输入与旧结果并聚焦输入框；输入法/修饰键/长按不误清，生成中则先停止。
    await page.locator('#textInput').fill('练习');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"]');
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    assert.notEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.welcome-card');
    assert.deepEqual(await page.evaluate(() => ({
      value: document.querySelector('#textInput').value,
      activeId: document.activeElement && document.activeElement.id,
      clearHidden: document.querySelector('#clearBtn').hidden,
      analyzeDisabled: document.querySelector('#analyzeBtn').disabled,
      charCount: document.querySelector('#charCount').textContent,
      resultCards: document.querySelectorAll('#resultRoot article').length,
      hasResult: document.body.classList.contains('has-result')
    })), { value: '', activeId: 'textInput', clearHidden: true, analyzeDisabled: true, charCount: '0 / 3000', resultCards: 0, hasResult: false }, '焦点不在输入框时 Esc 也应清空并复位');
    await page.locator('#textInput').fill('银行');
    for (const init of [{ key: 'Escape', isComposing: true, keyCode: 229 }, { key: 'Escape', ctrlKey: true }, { key: 'Escape', shiftKey: true }, { key: 'Escape', repeat: true }]) {
      await page.locator('#textInput').dispatchEvent('keydown', init);
      await page.waitForTimeout(40);
      assert.equal(await page.locator('#textInput').inputValue(), '银行', 'IME/修饰键/长按不应触发 Esc 清空：' + JSON.stringify(init));
    }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#textInput').inputValue(), '');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput', '输入框有焦点时 Esc 清空后仍聚焦输入框');
    const beforeEscCancel = await page.evaluate(() => window.__mock.calls.cancelled.length);
    await page.evaluate(() => { window.__mock.slow = true; });
    await page.locator('#textInput').fill(passage);
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('#streamingCard .stream-cursor');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.welcome-card');
    assert.deepEqual(await page.evaluate(() => ({
      value: document.querySelector('#textInput').value,
      activeId: document.activeElement && document.activeElement.id,
      cards: document.querySelectorAll('#resultRoot article').length,
      cancelled: window.__mock.calls.cancelled.length,
      busy: document.querySelector('#resultRoot').getAttribute('aria-busy'),
      btnLabel: document.querySelector('#analyzeBtn .btn-label').textContent
    })), { value: '', activeId: 'textInput', cards: 0, cancelled: beforeEscCancel + 1, busy: 'false', btnLabel: '读懂它' }, '流式生成中按 Esc 应取消任务并清空复位');
    await page.waitForTimeout(650);
    assert.equal(await page.locator('#resultRoot article').count(), 0, 'Esc 取消后的迟到流式分片不应重建卡片');
    assert.equal(await page.locator('.welcome-card').count(), 1);
    await page.evaluate(() => { window.__mock.slow = false; });
    passed.push('Esc 快捷清空：输入框内外均清空并回焦，IME/修饰键/长按不误清，生成中取消且迟到分片不回写；弹窗打开时只关闭弹窗并保留内容');

    // ===== v2.3：词典展示顺序、结果态入口切换、进一步问 AI 的多轮追问 ===== //
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '欢迎态设置按钮可见');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), true, '欢迎态不显示进一步问 AI');
    await page.locator('#textInput').fill('练习');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"] .block-english');
    assert.equal(await page.locator('#settingsBtn').evaluate((el) => el.hidden), true, '搜索出结果后隐藏设置按钮');
    assert.equal(await page.locator('#followupBtn').isVisible(), true, '有释义结果时显示进一步问 AI 入口');
    assert.ok((await page.locator('#followupBtn').innerText()).includes('进一步问 AI'));
    const laterOrder = await page.locator('article.entry-card .entry-sections > *').evaluateAll((els) => els.map((el) => el.className));
    assert.ok(laterOrder.indexOf('synonyms') < laterOrder.indexOf('entry-block block-related') && laterOrder.indexOf('entry-block block-related') < laterOrder.indexOf('entry-block block-english'), '词典英语排在近反义词和相关组词之后：' + JSON.stringify(laterOrder));

    await page.locator('#followupBtn').click();
    await page.waitForFunction(() => { const p = document.querySelector('#followupPanel'); return p && !p.hidden; });
    await page.waitForTimeout(420);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'followupInput', '打开追问抽屉应聚焦追问输入框');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), true, '抽屉打开时隐藏右侧入口');
    assert.ok((await page.locator('#followupContextLabel').innerText()).includes('练习'), '追问面板应标明围绕当前词继续聊');
    assert.equal(await page.locator('#followupMessages .followup-empty').count(), 1);
    assert.equal(await page.locator('#followupMessages .followup-suggestion').count(), 3);
    await page.screenshot({ path: path.join(SHOTS, '20-followup-open.png') });

    // 空白问题不发请求；提示后仍可继续输入。
    await page.locator('#followupInput').fill('   ');
    assert.equal(await page.locator('#followupSend').isDisabled(), true, '只有空白时发送按钮禁用');
    await page.locator('#followupInput').press('Enter');
    await page.waitForFunction(() => document.querySelector('#toast').innerText.includes('先输入想继续问的问题'));
    assert.equal(await page.evaluate(() => window.__mock.calls.followUp.length), 0, '空白追问不应调用 AI');
    assert.equal(await page.locator('#followupMessages .followup-msg').count(), 0);

    // 第一轮：点击建议问题，流式收束成一条完整回答；上下文为当前词典结果。
    const firstQuestion = await page.locator('[data-action="followup-suggestion"]').first().getAttribute('data-question');
    await page.locator('[data-action="followup-suggestion"]').first().click();
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 2 && last && last.dataset.status === 'streaming' && last.querySelector('.stream-cursor'); });
    assert.equal(await page.locator('#followupSend').innerText(), '停止', '流式回答时发送按钮切换为停止');
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 2 && last && last.dataset.status === 'done'; });
    const firstRound = await page.evaluate(() => ({ messages: Array.from(document.querySelectorAll('#followupMessages .followup-msg')).map((el) => ({ role: el.dataset.role, status: el.dataset.status, text: el.innerText })), call: window.__mock.calls.followUp.at(-1) }));
    assert.deepEqual(firstRound.messages.map((m) => [m.role, m.status]), [['user', 'done'], ['assistant', 'done']]);
    assert.equal(firstRound.messages[0].text.trim(), firstQuestion);
    assert.ok(firstRound.messages[1].text.includes('AI · 继续讲解') && firstRound.messages[1].text.includes('qwen-max') && firstRound.messages[1].text.includes('换个更直白的说法') && firstRound.messages[1].text.includes('把一件事反复做'), '第一轮回答应展示模型、Markdown 标题与正文：' + firstRound.messages[1].text);
    assert.equal(firstRound.call.question, firstQuestion);
    assert.deepEqual(firstRound.call.history, [], '第一轮没有历史');
    assert.equal(firstRound.call.context.kind, 'dictionary');
    assert.equal(firstRound.call.context.label, '词典释义');
    assert.equal(firstRound.call.context.query, '练习');
    assert.ok(firstRound.call.context.dictionary.includes('为了获得熟练技巧而经常进行某种动作') && firstRound.call.context.dictionary.includes('相关组词') && firstRound.call.context.dictionary.includes('英语'), '追问上下文应携带当前完整词典释义');
    assert.deepEqual({ aiEnabled: firstRound.call.aiEnabled, model: firstRound.call.model, deepThinking: firstRound.call.deepThinking }, { aiEnabled: true, model: 'qwen-max', deepThinking: true }, '追问应沿用设置中的模型与深度思考');
    assert.equal(await page.locator('#followupInput').inputValue(), '', '发送后清空追问输入框');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), true, '已有对话时仍隐藏右侧入口');

    // 第二轮：用 Enter 发送，自动带上第一轮完整问答作为历史。
    const secondQuestion = '能再举一个学习场景的例子吗？';
    await page.locator('#followupInput').fill(secondQuestion);
    assert.equal(await page.locator('#followupCount').innerText(), Array.from(secondQuestion).length + ' / 1000');
    assert.equal(await page.locator('#followupSend').isEnabled(), true);
    await page.locator('#followupInput').press('Enter');
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 4 && last && last.dataset.status === 'done'; });
    const secondRound = await page.evaluate(() => ({ last: document.querySelector('#followupMessages .followup-msg:last-child').innerText, call: window.__mock.calls.followUp.at(-1), cancelledBefore: window.__mock.calls.followupCancelled.length }));
    assert.ok(secondRound.last.includes('再举两个生活里的例子') && secondRound.last.includes('课堂上') && secondRound.last.includes('练习划船'), '第二轮回答应正常完成：' + secondRound.last);
    assert.equal(secondRound.call.question, secondQuestion);
    assert.equal(secondRound.call.history.length, 2, '第二轮应携带第一轮的一问一答');
    assert.deepEqual(secondRound.call.history[0], { role: 'user', content: firstQuestion });
    assert.equal(secondRound.call.history[1].role, 'assistant');
    assert.ok(secondRound.call.history[1].content.startsWith('## 换个更直白的说法') && secondRound.call.history[1].content.includes('把一件事反复做'), '历史中的回答应是完整正式答案：' + secondRound.call.history[1].content);
    assert.equal(secondRound.cancelledBefore, 0, '正常追问不应触发取消');
    await page.waitForTimeout(280);
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '21-followup-multiturn.png') });
    passed.push('v2.3 追问抽屉：结果态隐藏设置、显示进一步问 AI；打开后聚焦输入框，建议问题触发首轮流式回答，第二轮 Enter 自动携带完整历史');

    // 失败：保留已成功对话和错误说明，问题自动放回输入框，可直接重试。
    const errorQuestion = '这次再换个角度解释可以吗？';
    await page.locator('#followupInput').fill(errorQuestion);
    await page.evaluate(() => { window.__mock.failFollowup = true; });
    await page.locator('#followupInput').press('Enter');
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 6 && last && last.dataset.status === 'error'; });
    const errored = await page.evaluate(() => ({ last: document.querySelector('#followupMessages .followup-msg:last-child').innerText, markup: document.querySelector('#followupMessages .followup-msg:last-child').textContent, input: document.querySelector('#followupInput').value, sendDisabled: document.querySelector('#followupSend').disabled, calls: window.__mock.calls.followUp.length }));
    assert.ok(errored.last.includes('AI 追问时遇到了意外问题，可以再试一次。') && errored.markup.includes('follow-up network down'), '应显示可读错误和可展开的问题线索：' + errored.last);
    assert.equal(errored.input, errorQuestion, '失败后应把原问题放回输入框');
    assert.equal(errored.sendDisabled, false);
    assert.equal(errored.calls, 3);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SHOTS, '22-followup-error.png') });
    await page.locator('#followupInput').press('Enter');
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 8 && last && last.dataset.status === 'done'; });
    const retried = await page.evaluate(() => ({ last: document.querySelector('#followupMessages .followup-msg:last-child').innerText, input: document.querySelector('#followupInput').value, call: window.__mock.calls.followUp.at(-1), states: Array.from(document.querySelectorAll('#followupMessages .followup-msg')).map((el) => el.dataset.role + ':' + el.dataset.status) }));
    assert.ok(retried.last.includes('每天进步一点点'), '重试成功后显示新的回答：' + retried.last);
    assert.equal(retried.input, '');
    assert.deepEqual(retried.states, ['user:done', 'assistant:done', 'user:done', 'assistant:done', 'user:done', 'assistant:error', 'user:done', 'assistant:done']);
    assert.equal(retried.call.question, errorQuestion);
    assert.equal(retried.call.history.length, 4, '重试只携带之前成功的两轮问答');
    assert.equal(retried.call.history.some((m) => m.content.includes(errorQuestion)), false, '失败问答不应污染后续历史');
    passed.push('v2.3 追问失败恢复：错误卡带问题线索并把原问题放回输入框，重试成功，失败轮不进入历史');

    // 取消：停止按钮只取消当前追问；已回答内容保留，迟到分片不回写，下一问不携带被取消的残片。
    const cancelQuestion = '把「练习」和「复习」对比一下，好吗？';
    await page.evaluate(() => { window.__mock.slow = true; });
    await page.locator('#followupInput').fill(cancelQuestion);
    await page.locator('#followupInput').press('Enter');
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 10 && last && last.dataset.status === 'streaming' && last.querySelector('.stream-cursor'); });
    assert.equal(await page.locator('#followupSendLabel').innerText(), '停止');
    const mainCancelsBeforeFollowup = await page.evaluate(() => window.__mock.calls.cancelled.length);
    await page.locator('#followupSend').click();
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 10 && last && last.dataset.status === 'cancelled'; });
    const stopped = await page.evaluate(() => ({ text: document.querySelector('#followupMessages .followup-msg:last-child').innerText, label: document.querySelector('#followupSendLabel').textContent, sendDisabled: document.querySelector('#followupSend').disabled, cancels: window.__mock.calls.followupCancelled.slice(), calls: window.__mock.calls.followUp.length, mainCancels: window.__mock.calls.cancelled.length, mainCards: document.querySelectorAll('#resultRoot article').length }));
    const cancelId = stopped.cancels.at(-1);
    assert.ok(stopped.text.includes('已停止回答，可以重新提问。'), '应标记为已停止并保留已生成的内容：' + stopped.text);
    assert.equal(stopped.label, '发送');
    assert.equal(stopped.sendDisabled, true);
    assert.equal(stopped.calls, 5);
    assert.equal(typeof cancelId, 'number', '应调用独立的 cancelFollowUp 并携带追问任务 id');
    assert.equal(stopped.mainCancels, mainCancelsBeforeFollowup, '停止追问不应取消主任务');
    assert.equal(stopped.mainCards, 1, '停止追问不应移除主释义');
    await page.waitForTimeout(650);
    const afterLate = await page.evaluate(() => document.querySelector('#followupMessages .followup-msg:last-child').innerText);
    assert.equal(afterLate, stopped.text, '取消后的迟到分片不应继续写入界面');
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '23-followup-cancelled.png') });
    await page.evaluate(() => { window.__mock.slow = false; });
    const cancelCall = await page.evaluate(() => window.__mock.calls.followUp[4]);
    assert.equal(cancelCall.question, cancelQuestion);
    assert.equal(cancelCall.history.length, 6, '取消轮应携带三场成功问答的历史');
    assert.equal(cancelCall.history.filter((m) => m.role === 'user' && m.content === errorQuestion).length, 1, '失败轮不进入历史，重试成功的那一轮正常保留');
    assert.equal(cancelCall.history.some((m) => m.content.includes('AI 追问时遇到了意外问题') || m.content.includes('follow-up network down')), false, '历史不应包含失败卡片的错误文本');

    const afterCancelQuestion = '我明白了，最后帮我总结成一句话。';
    await page.locator('#followupInput').fill(afterCancelQuestion);
    await page.locator('#followupInput').press('Enter');
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 12 && last && last.dataset.status === 'done'; });
    const afterCancelCall = await page.evaluate(() => ({ call: window.__mock.calls.followUp.at(-1), last: document.querySelector('#followupMessages .followup-msg:last-child').innerText }));
    assert.equal(afterCancelCall.call.question, afterCancelQuestion);
    assert.equal(afterCancelCall.call.history.length, 6, '取消轮不应进入下一问历史');
    assert.equal(afterCancelCall.call.history.some((m) => m.content.includes(cancelQuestion)), false, '取消轮不应进入下一问历史');
    assert.equal(afterCancelCall.call.history.filter((m) => m.role === 'user' && m.content === errorQuestion).length, 1, '历史只保留重试成功的那一轮问答');
    assert.equal(afterCancelCall.call.history.length, 6, '失败尝试和取消轮都不占用历史轮次');
    assert.ok(afterCancelCall.last.includes('每天进步一点点') && afterCancelCall.last.includes('AI · 继续讲解'));
    passed.push('v2.3 追问取消与隔离：停止按钮只中止当前追问，保留已答内容和主释义；迟到分片不回写，失败轮与取消轮均不污染下一问历史');

    // 关闭抽屉再打开，对话保留；Esc 先收抽屉并回焦主输入框，不丢当前词。
    await page.locator('#followupClose').click();
    await page.waitForFunction(() => document.querySelector('#followupPanel').hidden);
    assert.equal(await page.locator('#followupBtn').isVisible(), true);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput', '关闭抽屉后焦点回到主输入框');
    assert.equal(await page.locator('#textInput').inputValue(), '练习');
    assert.equal(await page.locator('article.entry-card').count(), 1, '关闭抽屉不应清除释义');
    await page.locator('#followupBtn').click();
    await page.waitForFunction(() => !document.querySelector('#followupPanel').hidden);
    assert.equal(await page.locator('#followupMessages .followup-msg').count(), 12, '重新打开抽屉应保留当前对话');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#followupPanel').hidden);
    assert.equal(await page.locator('#textInput').inputValue(), '练习', 'Esc 收起追问抽屉时不应清空主输入框');
    assert.equal(await page.locator('article.entry-card').count(), 1, 'Esc 收起追问抽屉时不应清除当前释义');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'textInput', 'Esc 收起抽屉后焦点回到主输入框');
    assert.equal(await page.locator('#followupBtn').isVisible(), true);

    // 发起新搜索会结束旧话题：对话、输入草稿和抽屉状态都清空。
    await page.locator('#textInput').fill('山');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && h.querySelectorAll('ruby').length === 1 && h.querySelector('ruby').childNodes[0].textContent === '山'; });
    assert.equal(await page.locator('#followupPanel').evaluate((el) => el.hidden), true);
    assert.equal(await page.locator('#followupMessages .followup-msg').count(), 0, '新搜索应清空上一话题的消息');
    assert.equal(await page.evaluate(() => window.__mock.calls.followUp.length), 6, '新搜索本身不应自动请求追问');
    await page.locator('#followupBtn').click();
    await page.waitForFunction(() => !document.querySelector('#followupPanel').hidden);
    assert.equal(await page.locator('#followupMessages .followup-empty').count(), 1, '新词打开抽屉应是新话题的空状态');
    assert.ok((await page.locator('#followupContextLabel').innerText()).includes('山'));
    await page.locator('#followupClose').click();
    await page.waitForFunction(() => document.querySelector('#followupPanel').hidden);

    // AI 回答同样可以继续追问：上下文换成 AI 问答而不是旧词典。
    await page.locator('#textInput').fill('赛博孟德尔');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    assert.equal(await page.locator('#followupBtn').isVisible(), true, 'AI 回答后也显示进一步问 AI');
    await page.locator('#followupBtn').click();
    await page.waitForFunction(() => !document.querySelector('#followupPanel').hidden);
    assert.equal(await page.locator('#followupMessages .followup-empty').count(), 1);
    await page.locator('[data-action="followup-suggestion"]').first().click();
    await page.waitForFunction(() => { const ms = document.querySelectorAll('#followupMessages .followup-msg'); const last = ms[ms.length - 1]; return ms.length === 2 && last && last.dataset.status === 'done'; });
    const aiFollowup = await page.evaluate(() => window.__mock.calls.followUp.at(-1));
    assert.equal(aiFollowup.context.kind, 'lexical');
    assert.equal(aiFollowup.context.label, 'AI 释义');
    assert.equal(aiFollowup.context.query, '赛博孟德尔');
    assert.ok(aiFollowup.context.answer.includes('赛博孟德尔') && aiFollowup.context.answer.includes('并非学术术语'), 'AI 回答追问应携带当前完整回答');
    assert.equal(Object.prototype.hasOwnProperty.call(aiFollowup.context, 'dictionary'), false, 'AI 回答上下文不应混入旧词典');
    assert.deepEqual(aiFollowup.history, []);
    await page.locator('#followupClose').click();
    await page.waitForFunction(() => document.querySelector('#followupPanel').hidden);
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'));
    passed.push('v2.3 新话题与 AI 上下文：关闭或 Esc 可收起抽屉且保留对话与释义，新搜索清空旧会话；AI 回答也能围绕自身内容继续追问');

    // 窄窗布局截图。
    await page.locator('#textInput').fill(passage);
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    await page.setViewportSize({ width: 520, height: 780 });
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '窄屏不应横向溢出');
    await page.screenshot({ path: path.join(SHOTS, '11-narrow.png') });
    assert.equal(await page.locator('#settingsBtn').evaluate((el) => el.hidden), true, '窄屏结果态同样隐藏设置');
    assert.equal(await page.locator('#followupBtn').isVisible(), true, '窄屏结果态可见进一步问 AI');
    await page.locator('#followupBtn').click();
    await page.waitForFunction(() => !document.querySelector('#followupPanel').hidden);
    await page.waitForTimeout(420);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '窄屏追问抽屉不应横向溢出');
    const narrowDrawer = await page.evaluate(() => { const p = document.querySelector('#followupPanel').getBoundingClientRect(); const h = document.querySelector('.followup-head').getBoundingClientRect(); const c = document.querySelector('.followup-composer').getBoundingClientRect(); return { left: p.left, right: p.right, width: p.width, top: p.top, bottom: p.bottom, headTop: h.top, composerBottom: c.bottom, viewportWidth: innerWidth, viewportHeight: innerHeight }; });
    assert.ok(narrowDrawer.left >= -1 && narrowDrawer.right <= narrowDrawer.viewportWidth + 1, '追问抽屉应完整留在窄视口内：' + JSON.stringify(narrowDrawer));
    assert.ok(narrowDrawer.headTop >= narrowDrawer.top - 1 && narrowDrawer.composerBottom <= narrowDrawer.bottom + 1, '窄屏抽屉标题与输入区应可见：' + JSON.stringify(narrowDrawer));
    await page.screenshot({ path: path.join(SHOTS, '24-followup-narrow.png') });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#followupPanel').hidden);
    assert.equal(await page.locator('#textInput').inputValue(), passage, '窄屏 Esc 先收抽屉并保留主输入');
    assert.equal(await page.locator('article.ai-card').count(), 1);
    await page.locator('#clearBtn').click();
    await page.waitForSelector('.welcome-card');
    assert.equal(await page.locator('#settingsBtn').isVisible(), true, '窄屏回到欢迎态后可见设置');
    assert.equal(await page.locator('#followupBtn').evaluate((el) => el.hidden), true);
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SHOTS, '12-narrow-settings.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '窄屏弹窗不应横向溢出');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    passed.push('窄屏适配：520px 宽无横向溢出，结果态可开合追问抽屉，欢迎态可见设置弹窗');

    // ===== v2.4：发音（可控 SpeechSynthesis 假桩，不实际出声） =====
    const speechPure = require(path.join(PLUGIN, 'app.js'));
    await page.setViewportSize({ width: 1000, height: 780 });
    await page.evaluate(() => { window.__mock.chunkDelay = 1; window.__mock.slow = false; });
    await page.locator('#textInput').fill('练习');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const a = window.__mock.calls.analyze.at(-1); const h = document.querySelector('article.entry-card .headword'); return a && a.raw === '练习' && h && Array.from(h.querySelectorAll('ruby')).map((r) => r.childNodes[0].textContent).join('') === '练习'; });
    const entrySpeak = page.locator('article.entry-card [data-action="speak"][data-speech-kind="entry"]');
    assert.equal(await entrySpeak.count(), 1, '词典词条应有一个发音按钮');
    assert.equal(await entrySpeak.innerText(), '发音');
    assert.equal(await entrySpeak.getAttribute('aria-label'), '朗读「练习」');
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => window.__speech.spoken.length), 0, '查词不应自动发声');
    await entrySpeak.click();
    const firstSpeech = await page.evaluate(() => { const s = window.__speech; const u = s.spoken[s.spoken.length - 1]; const b = document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]'); return { count: s.spoken.length, cancels: s.cancelCount, text: u.text, lang: u.lang, voice: u.voice && u.voice.name, rate: u.rate, pitch: u.pitch, volume: u.volume, onend: typeof u.onend, onerror: typeof u.onerror, label: b.innerText.trim(), aria: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('is-speaking') }; });
    assert.equal(firstSpeech.count, 1);
    assert.equal(firstSpeech.text, '练习');
    assert.equal(firstSpeech.lang, 'zh-CN');
    assert.equal(firstSpeech.voice, 'Microsoft Huihui Desktop', '应优先本机同语种语音而非远端语音');
    assert.deepEqual([firstSpeech.rate, firstSpeech.pitch, firstSpeech.volume], [1, 1, 1]);
    assert.deepEqual([firstSpeech.onend, firstSpeech.onerror], ['function', 'function']);
    assert.deepEqual([firstSpeech.label, firstSpeech.aria, firstSpeech.pressed, firstSpeech.active], ['停止', '停止朗读', 'true', true]);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, '25-pronunciation-playing.png') });
    await page.evaluate(() => window.__speech.finishLast());
    assert.deepEqual(await entrySpeak.evaluate((b) => [b.innerText.trim(), b.getAttribute('aria-label'), b.getAttribute('aria-pressed'), b.classList.contains('is-speaking')]), ['发音', '朗读「练习」', 'false', false], '朗读结束后应恢复待机态');
    const beforeEntrySwitch = await page.evaluate(() => ({ cancels: window.__speech.cancelCount, count: window.__speech.spoken.length }));
    await entrySpeak.click();
    await entrySpeak.click();
    const afterEntryStop = await page.evaluate(() => ({ cancels: window.__speech.cancelCount, count: window.__speech.spoken.length }));
    assert.ok(afterEntryStop.cancels > beforeEntrySwitch.cancels, '再次点击应取消系统朗读');
    assert.equal(afterEntryStop.count, beforeEntrySwitch.count + 1, '停止不应新建朗读');
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#toast').evaluate((el) => el.classList.contains('is-visible')), false);
    passed.push('词典发音：按钮语义、本机同语种语音、朗读/停止切换与结束复原');

    // 切换词条要取消旧朗读；旧 utterance 的迟到 onend 不能结束新朗读。
    await entrySpeak.click();
    const beforeNewWord = await page.evaluate(() => { const s = window.__speech; window.__oldPracticeSpeech = s.spoken[s.spoken.length - 1]; return { cancels: s.cancelCount, count: s.spoken.length }; });
    await page.locator('#textInput').fill('山');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const h = document.querySelector('article.entry-card .headword'); return h && h.querySelector('ruby') && h.querySelector('ruby').childNodes[0].textContent === '山'; });
    const afterNewWord = await page.evaluate(() => ({ cancels: window.__speech.cancelCount, count: window.__speech.spoken.length, active: document.querySelectorAll('#resultRoot .is-speaking').length }));
    assert.ok(afterNewWord.cancels > beforeNewWord.cancels, '查新词应取消正在进行的旧朗读');
    assert.equal(afterNewWord.count, beforeNewWord.count, '查词本身不应开始朗读');
    assert.equal(afterNewWord.active, 0);
    const mountainSpeak = page.locator('article.entry-card [data-action="speak"][data-speech-kind="entry"]');
    await mountainSpeak.click();
    assert.equal(await mountainSpeak.getAttribute('aria-pressed'), 'true');
    assert.equal((await page.evaluate(() => window.__speech.spoken.at(-1).text)), '山');
    await page.evaluate(() => { if (typeof window.__oldPracticeSpeech.onend === 'function') window.__oldPracticeSpeech.onend({ type: 'end' }); });
    assert.equal(await mountainSpeak.getAttribute('aria-pressed'), 'true', '已取消旧朗读的迟到 onend 不应影响新词朗读');
    await page.evaluate(() => window.__speech.finishLast());
    assert.equal(await mountainSpeak.getAttribute('aria-pressed'), 'false');
    passed.push('朗读隔离：换词即停旧朗读，旧 utterance 的迟到回调不影响当前词');

    // AI 长回答：去掉 Markdown，按长度分句，只由最后一块结束整段朗读。
    await page.locator('#textInput').fill('赛博孟德尔');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const t = document.querySelector('article.ai-card[data-result-kind="ai"] .ai-title'); return t && t.textContent.includes('赛博孟德尔'); });
    const answerSpeak = page.locator('article.ai-card[data-result-kind="ai"] [data-speech-kind="answer"]');
    const sourceSpeak = page.locator('article.ai-card[data-result-kind="ai"] [data-speech-kind="source"]');
    assert.equal(await answerSpeak.count(), 1);
    assert.equal(await sourceSpeak.count(), 1);
    assert.deepEqual([await answerSpeak.innerText(), await answerSpeak.getAttribute('aria-label'), await sourceSpeak.innerText()], ['朗读', '朗读 AI 回答', '朗读原文']);
    const beforeAnswer = await page.evaluate(() => window.__speech.spoken.length);
    await answerSpeak.click();
    const answerSpeech = await page.evaluate((start) => window.__speech.spoken.slice(start).map((u) => ({ text: u.text, length: Array.from(u.text).length, lang: u.lang, voice: u.voice && u.voice.name, rate: u.rate, pitch: u.pitch, volume: u.volume, hasEnd: typeof u.onend === 'function', hasError: typeof u.onerror === 'function' })), beforeAnswer);
    const expectedAnswerSpeech = speechPure.speechTextFromMarkdown(fallbackAnswer);
    assert.ok(answerSpeech.length > 1, '长回答应拆成多块朗读');
    assert.equal(answerSpeech.map((u) => u.text).join('').replace(/\s+/g, ''), expectedAnswerSpeech.replace(/\s+/g, ''), '朗读正文应是去除 Markdown 后保留文字与标点的完整回答');
    assert.ok(!answerSpeech.map((u) => u.text).join('').includes('**') && !answerSpeech.map((u) => u.text).join('').includes('##'));
    answerSpeech.forEach((u, i) => {
      assert.ok(u.length > 0 && u.length <= 160, '每块朗读应受长度限制：' + u.length);
      assert.deepEqual([u.lang, u.voice, u.rate, u.pitch, u.volume], ['zh-CN', 'Microsoft Huihui Desktop', 1, 1, 1]);
      assert.equal(u.hasError, true);
      assert.equal(u.hasEnd, i === answerSpeech.length - 1, '仅最后一块负责还原按钮状态');
    });
    assert.deepEqual([await answerSpeak.innerText(), await answerSpeak.getAttribute('aria-pressed'), await sourceSpeak.getAttribute('aria-pressed')], ['停止', 'true', 'false']);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, '26-pronunciation-answer.png') });
    const beforeSourceSwitch = await page.evaluate(() => ({ cancels: window.__speech.cancelCount, count: window.__speech.spoken.length }));
    await sourceSpeak.click();
    assert.deepEqual([await answerSpeak.evaluate((b) => [b.innerText.trim(), b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]), await sourceSpeak.evaluate((b) => [b.innerText.trim(), b.getAttribute('aria-pressed')])], [['朗读', '朗读 AI 回答', 'false'], ['停止', 'true']], '切换到朗读原文时回答按钮应复位');
    const afterSourceSwitch = await page.evaluate(() => ({ cancels: window.__speech.cancelCount, count: window.__speech.spoken.length, text: window.__speech.spoken.at(-1).text }));
    assert.ok(afterSourceSwitch.cancels > beforeSourceSwitch.cancels);
    assert.equal(afterSourceSwitch.count, beforeSourceSwitch.count + 1);
    assert.equal(afterSourceSwitch.text, '赛博孟德尔');
    await page.evaluate((oldIndex) => { const u = window.__speech.spoken[oldIndex]; if (typeof u.onend === 'function') u.onend({ type: 'end' }); }, beforeSourceSwitch.count - 1);
    assert.equal(await sourceSpeak.getAttribute('aria-pressed'), 'true', '旧回答的迟到 onend 不应结束正在读的原文');
    assert.equal(await answerSpeak.getAttribute('aria-pressed'), 'false');
    await sourceSpeak.click();
    assert.equal(await sourceSpeak.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => window.__speech.spoken.length), afterSourceSwitch.count);
    passed.push('AI 回答与原文发音：长回答剥离 Markdown 分句，末块收尾，回答/原文切换互不干扰');

    // 纯英文内容选择英文语音。
    await page.locator('#textInput').fill('Hello world.');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const t = document.querySelector('article.ai-card[data-result-kind="ai"] .ai-title'); return t && t.textContent.includes('Hello world.'); });
    await sourceSpeak.click();
    const englishSpeech = await page.evaluate(() => { const u = window.__speech.spoken.at(-1); return { text: u.text, lang: u.lang, voice: u.voice && u.voice.name }; });
    assert.deepEqual(englishSpeech, { text: 'Hello world.', lang: 'en-US', voice: 'Fake English' });
    await sourceSpeak.click();
    assert.equal(await sourceSpeak.getAttribute('aria-pressed'), 'false');
    passed.push('英文原文：使用 en-US 与本机英文语音，停顿标点不会被吞掉');

    // 手动 AI 补充：完成后可朗读；切回词典发音时停止并复位补充卡。
    await page.locator('#textInput').fill('练习');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction(() => { const a = window.__mock.calls.analyze.at(-1); const h = document.querySelector('article.entry-card .headword'); return a && a.raw === '练习' && h && Array.from(h.querySelectorAll('ruby')).map((r) => r.childNodes[0].textContent).join('') === '练习'; });
    await page.locator('.dictionary-ai-entry [data-action="explain-with-ai"]').click();
    await page.waitForSelector('#supplementCard[data-state="done"]');
    const supplementSpeak = page.locator('#supplementCard [data-action="speak"][data-speech-kind="supplement"]');
    assert.equal(await supplementSpeak.count(), 1);
    assert.deepEqual([await supplementSpeak.innerText(), await supplementSpeak.getAttribute('aria-label')], ['朗读', '朗读 AI 补充释义']);
    const beforeSupplementSpeak = await page.evaluate(() => window.__speech.spoken.length);
    await supplementSpeak.click();
    const supplementSpeech = await page.evaluate((start) => window.__speech.spoken.slice(start).map((u) => ({ text: u.text, lang: u.lang, voice: u.voice && u.voice.name })), beforeSupplementSpeak);
    assert.equal(supplementSpeech.map((u) => u.text).join('').replace(/\s+/g, ''), speechPure.speechTextFromMarkdown(supplementAnswer).replace(/\s+/g, ''));
    assert.ok(supplementSpeech.every((u) => u.lang === 'zh-CN' && u.voice === 'Microsoft Huihui Desktop'));
    assert.equal(await supplementSpeak.getAttribute('aria-pressed'), 'true');
    const beforeSupplementSwitch = await page.evaluate(() => window.__speech.cancelCount);
    await entrySpeak.click();
    assert.deepEqual(await supplementSpeak.evaluate((b) => [b.innerText.trim(), b.getAttribute('aria-label'), b.getAttribute('aria-pressed'), b.classList.contains('is-speaking')]), ['朗读', '朗读 AI 补充释义', 'false', false], '切换朗读目标后补充卡按钮应复位');
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.__speech.spoken.at(-1).text), '练习');
    assert.ok((await page.evaluate(() => window.__speech.cancelCount)) > beforeSupplementSwitch);
    await entrySpeak.click();
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    passed.push('AI 补充朗读：使用补充正文的去 Markdown 文本，切回词典发音会停止补充并复位');

    // 系统语音报错、speak 同步抛错、引擎取消事件、失败后恢复。
    await entrySpeak.click();
    await page.evaluate(() => window.__speech.failLast('synthesis-failed'));
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    let toastState = await page.evaluate(() => ({ visible: document.querySelector('#toast').classList.contains('is-visible'), text: document.querySelector('#toast').innerText }));
    assert.equal(toastState.visible, true);
    assert.ok(toastState.text.includes('语音暂时不可用，请检查系统语音设置后再试。'));
    const beforeThrow = await page.evaluate(() => { window.__speech.failSpeak = true; return window.__speech.spoken.length; });
    await entrySpeak.click();
    toastState = await page.evaluate(() => ({ visible: document.querySelector('#toast').classList.contains('is-visible'), text: document.querySelector('#toast').innerText, count: window.__speech.spoken.length, fail: window.__speech.failSpeak }));
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false', 'speak 同步抛错后不应卡在播放态');
    assert.deepEqual([toastState.count, toastState.fail, toastState.visible], [beforeThrow, false, true]);
    assert.ok(toastState.text.includes('语音暂时不可用，请检查系统语音设置后再试。'));
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'), null, { timeout: 6000 });
    await entrySpeak.click();
    await page.evaluate(() => window.__speech.failLast('canceled'));
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#toast').evaluate((el) => el.classList.contains('is-visible')), false, '主动取消的 canceled 事件不应显示错误提示');
    await entrySpeak.click();
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'true', '一次朗读失败后仍可重新开始');
    await page.evaluate(() => window.__speech.finishLast());
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    passed.push('语音容错：onerror 与同步抛错会复位并提示，canceled 不报错，失败后可重新朗读');

    // 没有系统语音接口时静默降级：释义正常，不显示无效按钮、不抛异常。
    const beforeUnsupported = await page.evaluate(() => ({ analyze: window.__mock.calls.analyze.length, spoken: window.__speech.spoken.length, cancels: window.__speech.cancelCount }));
    await page.evaluate(() => { Object.defineProperty(window, 'speechSynthesis', { configurable: true, writable: true, value: undefined }); Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: undefined }); });
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction((n) => window.__mock.calls.analyze.length > n && !!document.querySelector('article.entry-card .def-text'), beforeUnsupported.analyze);
    assert.equal(await page.locator('#resultRoot [data-action="speak"]').count(), 0, '不支持语音时不渲染发音按钮');
    const unsupportedState = await page.evaluate(() => ({ spoken: window.__speech.spoken.length, cancels: window.__speech.cancelCount }));
    assert.deepEqual(unsupportedState, { spoken: beforeUnsupported.spoken, cancels: beforeUnsupported.cancels });
    await page.evaluate(() => { Object.defineProperty(window, 'speechSynthesis', { configurable: true, writable: true, value: window.__speech.synth }); Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: window.__speech.Utterance }); });
    const beforeRestoredAnalyze = await page.evaluate(() => window.__mock.calls.analyze.length);
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction((n) => window.__mock.calls.analyze.length > n && !!document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]'), beforeRestoredAnalyze);
    assert.equal(await entrySpeak.count(), 1, '语音能力恢复后重新渲染应带回发音按钮');
    await entrySpeak.click();
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => window.__speech.finishLast());
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false');
    passed.push('无语音接口降级：释义正常且不显示无效发音按钮，能力恢复后自动回到可用状态');

    // 真实 uTools 预览中 Web Speech 存在但不出声：Windows 上只要受限 preload 语音桥可用就优先系统 SAPI，仍复用同一套按钮与互斥。
    const beforeNativeAnalyze = await page.evaluate(() => { window.__oldNativeCard = document.querySelector('article.entry-card'); return { analyze: window.__mock.calls.analyze.length, webSpoken: window.__speech.spoken.length }; });
    await page.evaluate(() => {
      window.__nativeSpeech = { calls: [], stops: 0 };
      window.zcj.speakText = (text, lang, pinyin, readings) => {
        const call = { text, lang, pinyin, readings, settle: null };
        call.promise = new Promise((resolve) => { call.settle = resolve; });
        window.__nativeSpeech.calls.push(call);
        return call.promise;
      };
      window.zcj.stopSpeaking = () => {
        window.__nativeSpeech.stops += 1;
        window.__nativeSpeech.calls.slice().forEach((call) => { if (call.settle) { const resolve = call.settle; call.settle = null; resolve({ ok: true, cancelled: true }); } });
      };
    });
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction((n) => window.__mock.calls.analyze.length > n && document.querySelector('article.entry-card') && document.querySelector('article.entry-card') !== window.__oldNativeCard && !!document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]'), beforeNativeAnalyze.analyze);
    assert.equal(await entrySpeak.count(), 1, '原生桥可用时应渲染发音按钮');
    await entrySpeak.click();
    await page.waitForFunction(() => window.__nativeSpeech.calls.length === 1);
    let nativeState = await page.evaluate(() => ({ calls: window.__nativeSpeech.calls.map((c) => ({ text: c.text, lang: c.lang, pinyin: c.pinyin, readings: c.readings })), stops: window.__nativeSpeech.stops }));
    assert.deepStrictEqual(nativeState, { calls: [{ text: '练习', lang: 'zh-CN', pinyin: 'liàn xí', readings: undefined }], stops: 0 });
    assert.equal(await page.evaluate(() => window.__speech.spoken.length), beforeNativeAnalyze.webSpoken, 'Web Speech 同时存在时也不得抢占 Windows 原生朗读');
    assert.deepEqual(await entrySpeak.evaluate((b) => [b.innerText.trim(), b.getAttribute('aria-label'), b.getAttribute('aria-pressed'), b.classList.contains('is-speaking')]), ['停止', '停止朗读', 'true', true], '原生朗读期间也应显示停止态');
    await page.screenshot({ path: path.join(SHOTS, '27-native-speech.png') });
    await page.evaluate(() => { const c = window.__nativeSpeech.calls[0]; c.settle({ ok: true }); c.settle = null; });
    await page.waitForFunction(() => document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'false');
    assert.equal(await page.evaluate(() => window.__nativeSpeech.stops), 0, '自然播放完成不应额外取消进程');
    await entrySpeak.click();
    await page.waitForFunction(() => window.__nativeSpeech.calls.length === 2 && document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'true');
    await entrySpeak.click();
    await page.waitForFunction(() => document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'false');
    assert.equal(await page.evaluate(() => window.__nativeSpeech.stops), 1, '再次点击停止应请求 preload 结束进程');
    assert.equal(await page.locator('#toast').evaluate((el) => el.classList.contains('is-visible')), false, '主动停止原生朗读不应报错');
    await entrySpeak.click();
    await page.waitForFunction(() => window.__nativeSpeech.calls.length === 3 && document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'true');
    await page.evaluate(() => { const c = window.__nativeSpeech.calls[2]; c.settle({ ok: false, code: 'voice-failed' }); c.settle = null; });
    await page.waitForFunction(() => document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'false' && document.querySelector('#toast').classList.contains('is-visible'));
    assert.ok((await page.locator('#toast').innerText()).includes('语音暂时不可用，请检查系统语音设置后再试。'));
    assert.equal(await page.evaluate(() => window.__nativeSpeech.stops), 2, '原生语音失败后清理会话但不再重复停止');
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('is-visible'), null, { timeout: 6000 });
    await entrySpeak.click();
    await page.waitForFunction(() => window.__nativeSpeech.calls.length === 4 && document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'true');
    const beforeNativeSwitch = await page.evaluate(() => { window.__oldNativeCard2 = document.querySelector('article.entry-card'); return window.__mock.calls.analyze.length; });
    await page.locator('#textInput').fill('山');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction((n) => window.__mock.calls.analyze.length > n && document.querySelector('article.entry-card') && document.querySelector('article.entry-card') !== window.__oldNativeCard2 && document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-label') === '朗读「山」', beforeNativeSwitch);
    assert.equal(await page.evaluate(() => window.__nativeSpeech.stops), 3, '换词时应停止上一段原生朗读');
    assert.equal(await entrySpeak.getAttribute('aria-pressed'), 'false', '旧朗读的完成回调不能把新词按钮留在停止态');
    await entrySpeak.click();
    await page.waitForFunction(() => window.__nativeSpeech.calls.length === 5);
    assert.deepStrictEqual(await page.evaluate(() => ({ text: window.__nativeSpeech.calls[4].text, lang: window.__nativeSpeech.calls[4].lang, pinyin: window.__nativeSpeech.calls[4].pinyin })), { text: '山', lang: 'zh-CN', pinyin: 'shān' });
    await page.evaluate(() => { const c = window.__nativeSpeech.calls[4]; c.settle({ ok: true }); c.settle = null; });
    await page.waitForFunction(() => document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'false');
    passed.push('Windows 原生语音优先：Web Speech 同时存在仍走系统 SAPI，自然结束、主动停止、失败提示与换词互斥均正确');

    // 词条发音除原文外还带页面主读音；SAPI 侧据此用音素纠正多音字，其他朗读不传词典读音。
    const beforeNativeShenqi = await page.evaluate(() => { window.__oldNativeCard3 = document.querySelector('article.entry-card'); return window.__mock.calls.analyze.length; });
    await page.locator('#textInput').fill('神祇');
    await page.locator('#analyzeBtn').click();
    await page.waitForFunction((n) => window.__mock.calls.analyze.length > n && document.querySelector('article.entry-card') && document.querySelector('article.entry-card') !== window.__oldNativeCard3 && document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-label') === '朗读「神祇」', beforeNativeShenqi);
    assert.ok((await page.locator('article.entry-card .primary-pinyin').innerText()).includes('shén qí'), '页面主读音应为 shén qí');
    await entrySpeak.click();
    await page.waitForFunction(() => window.__nativeSpeech.calls.length === 6);
    assert.deepStrictEqual(await page.evaluate(() => { const c = window.__nativeSpeech.calls[5]; return { text: c.text, lang: c.lang, pinyin: c.pinyin }; }), { text: '神祇', lang: 'zh-CN', pinyin: 'shén qí' }, '词条「神祇」应把原文与页面主读音一起交给原生桥');
    assert.equal(await page.evaluate(() => window.__nativeSpeech.stops), 3, '换词后未开始新朗读前不应误停旧进程');
    await page.evaluate(() => { const c = window.__nativeSpeech.calls[5]; c.settle({ ok: true }); c.settle = null; });
    await page.waitForFunction(() => document.querySelector('article.entry-card [data-action="speak"][data-speech-kind="entry"]')?.getAttribute('aria-pressed') === 'false');
    passed.push('词条朗读带上页面主读音：合成条目「神祇」以原文与 shén qí 交给原生桥，供 SAPI 按音素纠正多音字');

    // AI 语义审音：默认关闭；开启后用浏览器真实界面呈现校正与本地回退徽标（注音结果由 mock 提供）。
    await page.keyboard.press('Escape');
    await page.waitForSelector('#settingsBtn:visible');
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    assert.equal(await page.locator('#settingSemanticPinyin').isVisible(), true);
    assert.equal(await page.locator('#settingSemanticPinyin').isChecked(), false, 'AI 语义审音设置默认关闭');
    const semanticCopy = await page.locator('#semanticPinyinRow .setting-copy p').innerText();
    assert.ok(semanticCopy.includes('仅复核汉典／萌典确认未收录的字词') && semanticCopy.includes('以及不查词条的整句和段落'), '设置说明应明确审音仅覆盖双词典确认未收录的字词与整句、段落');
    assert.ok(semanticCopy.includes('任一词典查到就沿用词条读音') && semanticCopy.includes('查询异常也不审音'), '设置说明应写明任一词典命中或异常时不审音');
    assert.ok((await page.locator('#settingsDialog .privacy-note').innerText()).includes('AI 语义审音」（仅针对词典确认未收录的字词与整句、段落）'), '隐私说明应告知审音只会把确认未收录字词与句段交给 AI');
    await page.locator('#settingSemanticPinyin').check();
    await page.locator('#settingAll').check();
    await page.locator('#settingsSave').click();
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    assert.equal(await page.locator('#toast').innerText(), '设置已保存，AI 语义审音将在下次解读时生效');
    assert.deepEqual(await page.evaluate(() => ({ saved: window.__mock.settings.semanticPinyin, annotateAll: window.__mock.settings.annotateAll })), { saved: true, annotateAll: true });
    passed.push('AI 审音设置：默认未勾选，隐私说明明示原文将交 AI，保存开启并提示下次解读生效');

    await page.locator('#textInput').fill(reviewDemo);
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('.review-badge.is-ai');
    assert.equal(await page.locator('.review-badge').innerText(), 'AI 审音 · 校正 1 处');
    assert.ok((await page.locator('.review-badge').getAttribute('title')).includes('已校正 1 处读音'));
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.annotated-text ruby')).map((node) => [node.dataset.glyph, node.querySelector('rt').textContent])), [['齐', 'zhāi'], ['明', 'míng'], ['盛', 'shèng'], ['服', 'fú']], '审音后全文注音的「齐」应显示校正后的 zhāi，其余本地读音不变');
    await page.waitForSelector('article.ai-card[data-result-kind="ai"] [data-action="speak"][data-speech-kind="answer"]');
    await page.waitForTimeout(360); // 等结果卡淡入结束再留截图。
    await page.screenshot({ path: path.join(SHOTS, '31-semantic-review.png') });
    const beforeReviewNative = await page.evaluate(() => window.__nativeSpeech.calls.length);
    await page.locator('[data-action="speak"][data-speech-kind="source"]').click();
    await page.waitForFunction((n) => window.__nativeSpeech.calls.length === n + 1, beforeReviewNative);
    assert.deepStrictEqual(await page.evaluate((n) => { const c = window.__nativeSpeech.calls[n]; return { text: c.text, lang: c.lang, pinyin: c.pinyin, readings: c.readings }; }, beforeReviewNative), { text: '齐明盛服', lang: 'zh-CN', pinyin: '', readings: ['zhāi', 'míng', 'shèng', 'fú'] }, '原文朗读必须把页面最终审定的 zhāi 逐字交给原生语音');
    await page.evaluate((n) => { const c = window.__nativeSpeech.calls[n]; c.settle({ ok: true }); c.settle = null; }, beforeReviewNative);
    await page.waitForFunction(() => document.querySelector('[data-action="speak"][data-speech-kind="source"]')?.getAttribute('aria-pressed') === 'false');
    await page.locator('article.ai-card[data-result-kind="ai"] [data-action="speak"][data-speech-kind="answer"]').click();
    await page.waitForFunction((n) => window.__nativeSpeech.calls.length === n + 2, beforeReviewNative);
    const expectedReviewAnswerReadings = Array.from({ length: 52 }, () => '');
    for (const index of [5, 36]) for (let offset = 0; offset < 4; offset += 1) expectedReviewAnswerReadings[index + offset] = ['zhāi', 'míng', 'shèng', 'fú'][offset];
    expectedReviewAnswerReadings[13] = 'zhāi'; // 引号里的单字「齐」，只覆盖已校正的字。
    const answerNative = await page.evaluate((n) => { const c = window.__nativeSpeech.calls[n + 1]; return { text: c.text, lang: c.lang, pinyin: c.pinyin, readings: c.readings }; }, beforeReviewNative);
    assert.equal(answerNative.text, '一句话读懂 「齐明盛服」出自《中庸》。“齐”在这里读 zhāi，通“斋”，是斋戒的意思，不是整齐的齐。 细致拆解 “齐明盛服”指斋戒沐浴、穿戴庄重的礼服。');
    assert.equal(answerNative.lang, 'zh-CN'); assert.equal(answerNative.pinyin, '');
    assert.deepStrictEqual(answerNative.readings, expectedReviewAnswerReadings, '回答里的两处完整引文和唯一单字引语沿用审定读音，其余字交由原引擎按语境朗读');
    await page.evaluate((n) => { const c = window.__nativeSpeech.calls[n + 1]; c.settle({ ok: true }); c.settle = null; }, beforeReviewNative);
    await page.waitForFunction(() => document.querySelector('article.ai-card[data-result-kind="ai"] [data-action="speak"][data-speech-kind="answer"]')?.getAttribute('aria-pressed') === 'false');
    passed.push('AI 审音界面：校正后徽标显示校正 1 处，「齐」的可见 ruby 为 zhāi，其余字保持本地读音');
    passed.push('审音后的朗读：原文把 zhāi 逐字传出，回答只在完整引文与单字引语沿用校正，非候选字不强行指定读音');

    await page.keyboard.press('Escape');
    await page.waitForSelector('#settingsBtn:visible');
    await page.evaluate(() => { window.__mock.reviewAsFallback = true; });
    await page.locator('#textInput').fill(reviewDemo);
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('.review-badge.is-local');
    assert.equal(await page.locator('.review-badge').innerText(), '本地注音');
    assert.ok((await page.locator('.review-badge').getAttribute('title')).includes('已保留本地注音'));
    assert.equal(await page.locator('.annotated-text ruby').first().locator('rt').innerText(), 'qí', '审音失败回退时仍显示本地读音');
    const beforeFallbackNative = await page.evaluate(() => window.__nativeSpeech.calls.length);
    await page.locator('[data-action="speak"][data-speech-kind="source"]').click();
    await page.waitForFunction((n) => window.__nativeSpeech.calls.length === n + 1, beforeFallbackNative);
    assert.deepStrictEqual(await page.evaluate((n) => { const c = window.__nativeSpeech.calls[n]; return { text: c.text, readings: c.readings }; }, beforeFallbackNative), { text: '齐明盛服', readings: ['qí', 'míng', 'shèng', 'fú'] }, '审音失败时朗读必须与页面一起保留本地读音');
    await page.evaluate((n) => { const c = window.__nativeSpeech.calls[n]; c.settle({ ok: true }); c.settle = null; }, beforeFallbackNative);
    await page.waitForFunction(() => document.querySelector('[data-action="speak"][data-speech-kind="source"]')?.getAttribute('aria-pressed') === 'false');
    passed.push('AI 审音回退界面：返回本地注音时徽标与读音均明确显示本地结果');

    assert.deepEqual(errors, [], '页面不应出现未捕获异常或 console.error');
    fs.writeFileSync(path.join(SHOTS, 'report.json'), JSON.stringify({ ok: true, checks: passed, errors }, null, 2));
    console.log('浏览器实机验收通过：' + passed.length + ' 项');
    passed.forEach((x) => console.log('  ✓ ' + x));
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
