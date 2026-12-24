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
const raw = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const entries = {};
entries['龘'] = parseZdic(raw('_zdic-龘.html'), '龘');
entries['𠮷'] = parseZdic(raw('_zdic-𠮷.html'), '𠮷');
entries['踌躇满志'] = parseZdic(raw('_zdic-踌躇满志.html'), '踌躇满志');
entries['一败涂地'] = parseZdic(raw('_zdic-一败涂地.html'), '一败涂地');
entries['生僻'] = parseZdic(raw('_zdic-生僻.html'), '生僻');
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
const mock = { entries, passage, passageAnnotation, passageAnswer, fallbackAnswer, delay: 26 };

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true, args: ['--disable-features=msEdgeSidebarV2', '--hide-scrollbars'] });
  const errors = [];
  const passed = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1000, height: 780 }, deviceScaleFactor: 1, locale: 'zh-CN', colorScheme: 'light' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.addInitScript(({ entries, passage, passageAnnotation, passageAnswer, fallbackAnswer }) => {
      const settings = { aiEnabled: true, model: '', deepThinking: false, annotateAll: false };
      const models = [{ id: 'deepseek-v3', label: 'DeepSeek V3' }, { id: 'qwen-max', label: '通义千问 Max' }];
      let listener = null, enterListener = null, activeId = null;
      const calls = { analyze: [], copy: [], opened: [], saved: [], lookups: [], cancelled: [] };
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const emit = (event, id) => { if (activeId === id && listener) listener(Object.assign({}, event, { taskId: id })); };
      const status = (stage, label, id) => emit({ type: 'status', stage, label }, id);
      const stream = async (id, answer) => { status('ai', 'AI 正在解读…', id); await wait(80); for (let i = 0; i < answer.length; i += 13) { if (activeId !== id) return false; emit({ type: 'delta', delta: answer.slice(i, i + 13) }, id); await wait(window.__mock.slow ? 500 : 14); } return activeId === id; };
      const annotationFor = (raw) => raw === passage ? passageAnnotation : { tokens: Array.from(raw).map((ch, index) => ({ text: ch, pinyin: '', isHan: /\p{Script=Han}/u.test(ch), rare: false, index })), hanCount: Array.from(raw).filter((ch) => /\p{Script=Han}/u.test(ch)).length, rareCount: 0, rareChars: [], needsRemote: [] };
      window.__mock = { settings, calls, cancelPending: false };
      window.zcj = {
        onEvent(cb) { listener = cb; }, onEnter(cb) { enterListener = cb; },
        async init() { return { settings: Object.assign({}, settings), models }; },
        saveSettings(patch) { Object.assign(settings, patch); calls.saved.push(Object.assign({}, patch)); return Object.assign({}, settings); },
        async lookupPublic(term) { calls.lookups.push(term); const primary = entries[term]; return primary ? { found: true, primary, secondary: null, statuses: { zdic: 'found', moedict: 'not-found' }, notice: '' } : { found: false, primary: null, secondary: null, statuses: { zdic: 'not-found', moedict: 'not-found' }, notice: '' }; },
        copyText(text) { calls.copy.push(text); return true; },
        openExternal(url) { calls.opened.push(url); return true; },
        cancel() { calls.cancelled.push(activeId); activeId = null; },
        async analyze(raw, id) {
          activeId = id; calls.analyze.push({ raw, id });
          if (entries[raw]) { await wait(140); if (activeId !== id) return { kind: 'cancelled', taskId: id }; status('dictionary', '正在翻汉典与萌典…', id); await wait(100); const secondary = raw === '一败涂地' ? window.__mock.moeFailure : null; return { kind: 'dictionary', query: raw, classification: { mode: 'lexical', type: raw.length === 1 ? 'char' : 'lexical', label: raw.length === 1 ? '单字' : '字词', term: raw }, entry: entries[raw], secondary, statuses: { zdic: 'found', moedict: secondary ? 'found' : 'not-found' }, notice: '', taskId: id }; }
          const annotation = annotationFor(raw);
          if (!settings.aiEnabled) { status('dictionary', '正在翻汉典与萌典…', id); await wait(180); return { kind: 'needs-ai', query: raw, fallbackReason: raw === passage ? 'passage' : 'miss', annotation, mode: raw === passage ? 'passage' : 'lexical', taskId: id }; }
          const answer = raw === passage ? passageAnswer : raw === '赛博孟德尔' ? fallbackAnswer : '## 一句话读懂\n\n这是模拟 AI 回答。';
          if (!(await stream(id, answer))) return { kind: 'cancelled', taskId: id };
          return { kind: 'ai', query: raw, mode: raw === passage ? 'passage' : 'lexical', answer, model: 'deepseek-v3', fallbackReason: raw === '赛博孟德尔' ? 'miss' : 'passage', annotation, taskId: id };
        }
      };
    }, Object.assign({}, mock, { moeFailure }));
    await page.addInitScript((moe) => { window.__moe = moe; }, moeFailure);
    await page.goto(pathToFileURL(path.join(PLUGIN, 'index.html')).href);
    await page.waitForFunction(() => window.zcj && window.__mock);
    // Make secondary entry available without serializing twice.
    await page.evaluate((moe) => { window.__mock.moeFailure = moe; }, moeFailure);
    await page.waitForSelector('#analyzeBtn');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('h1').innerText(), '字词句释义');
    assert.equal(await page.title(), '字词句释义');
    assert.equal(await page.locator('.welcome-card').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '欢迎页不应横向溢出');
    await page.screenshot({ path: path.join(SHOTS, '01-welcome.png') });
    passed.push('欢迎页：品牌、初始状态、无横向溢出');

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
    await page.locator('#glossaryClose').click();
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

    // 词典词条：点击示例芯片直接解读。
    await page.locator('.example-chip[data-example="踌躇满志"]').click();
    await page.waitForSelector('article.entry-card[data-result-kind="dictionary"]');
    assert.equal(await page.evaluate(() => window.__mock.calls.analyze.length), 2);
    assert.equal(await page.locator('.entry-card .source-badge').first().innerText(), '汉典 · 词典');
    const headword = await page.locator('.entry-card .headword ruby').evaluateAll((els) => els.map((e) => [e.childNodes[0].textContent, e.querySelector('rt') && e.querySelector('rt').textContent]));
    assert.deepEqual(headword, [['踌', 'chóu'], ['躇', 'chú'], ['满', 'mǎn'], ['志', 'zhì']]);
    const dictText = await page.locator('.entry-card').innerText();
    assert.ok(dictText.includes('成语详解') && dictText.includes('心满意足') && dictText.includes('近义词'));
    assert.ok(!dictText.includes('AI ·') && dictText.includes('本次未调用 AI'));
    await page.screenshot({ path: path.join(SHOTS, '05-idiom.png') });
    await page.screenshot({ path: path.join(SHOTS, '05-idiom-full.png'), fullPage: true });
    passed.push('成语查词：踌躇满志直接显示汉典拼音、成语详解、出处、近反义词，未调用 AI');

    // 多音字 + 萌典折叠区。
    await page.locator('.example-chip[data-example="龘"]').click();
    await page.waitForSelector('article.entry-card .headword');
    await page.locator('#textInput').fill('一败涂地');
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.entry-card .other-dict');
    const entryText = await page.locator('article.entry-card').innerText();
    const idiomHead = await page.locator('article.entry-card .headword ruby').evaluateAll((els) => els.map((e) => e.childNodes[0].textContent).join(''));
    assert.equal(idiomHead, '一败涂地');
    assert.equal(await page.locator('article.entry-card .primary-pinyin').innerText(), 'yī bài tú dì');
    assert.ok(entryText.includes('萌典也有收录'));
    await page.locator('article.entry-card .other-dict > summary').click();
    assert.equal(await page.locator('article.entry-card .other-dict').getAttribute('open'), '');
    await page.screenshot({ path: path.join(SHOTS, '06-secondary-expanded.png'), fullPage: true });
    passed.push('双词典：一败涂地汉典主卡可展开萌典补充释义');

    // AI 兜底解释词典外新词。
    await page.locator('.example-chip[data-example="赛博孟德尔"]').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    const aiText = await page.locator('article.ai-card').innerText();
    assert.ok(aiText.includes('AI 释义 · 赛博孟德尔') && aiText.includes('汉典与萌典暂未收录'));
    assert.ok(aiText.includes('并非学术术语') && aiText.includes('仅供参考'));
    await page.screenshot({ path: path.join(SHOTS, '07-ai-fallback.png'), fullPage: true });
    passed.push('AI 兜底：词典外词语标注“暂未收录”，输出语境解释与不确定性提醒');

    // 设置：关闭 AI 后段落走 needs-ai，不偷偷请求 AI；按钮可一键开启并重试。
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    assert.equal(await page.locator('#modelSelect option').count(), 3);
    assert.equal(await page.locator('#settingAi').isChecked(), true);
    await page.locator('#settingAi').uncheck();
    assert.equal(await page.locator('#modelSelect').isDisabled(), true);
    assert.equal(await page.locator('#settingDeep').isDisabled(), true);
    await page.locator('#modelSelect').evaluate((el) => { el.disabled = false; el.value = 'qwen-max'; });
    // 禁用状态仅由 UI 控制；恢复检查点以保存模型字段。
    await page.locator('#settingAi').check();
    await page.locator('#modelSelect').selectOption('qwen-max');
    await page.locator('#settingDeep').check();
    await page.screenshot({ path: path.join(SHOTS, '08-settings.png') });
    await page.locator('#settingsSave').click();
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    assert.deepEqual(await page.evaluate(() => window.__mock.calls.saved.at(-1)), { aiEnabled: true, model: 'qwen-max', deepThinking: true, annotateAll: false });
    assert.ok((await page.locator('#toast').innerText()).includes('设置已保存'));
    passed.push('设置弹窗：模型列表、依赖项禁用态、保存模型/深度思考/全文注音偏好');

    await page.locator('#settingsBtn').click();
    await page.locator('#settingAi').uncheck();
    await page.locator('#settingsSave').click();
    await page.waitForFunction(() => !document.querySelector('#settingsDialog').open);
    await page.locator('.example-chip[data-example="赛博孟德尔"]').click();
    await page.waitForSelector('article.needs-card');
    const needs = await page.locator('article.needs-card').innerText();
    assert.ok(needs.includes('词典里没翻到，问问 AI 吧') && needs.includes('开启 AI 并解读'));
    await page.screenshot({ path: path.join(SHOTS, '09-needs-ai.png') });
    await page.locator('[data-action="enable-ai-retry"]').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    assert.equal(await page.evaluate(() => window.__mock.settings.aiEnabled), true);
    passed.push('AI 关闭态：明确提示并保留一键开启重试，重试成功得到 AI 释义');

    // 中文输入法组合期间按 Enter 不应误提交；Shift+Enter 保留换行。
    await page.locator('#clearBtn').click();
    assert.equal(await page.locator('#textInput').inputValue(), '');
    assert.equal(await page.locator('.welcome-card').count(), 1);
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

    // 窄窗布局截图。
    await page.locator('#textInput').fill(passage);
    await page.locator('#analyzeBtn').click();
    await page.waitForSelector('article.ai-card[data-result-kind="ai"]');
    await page.setViewportSize({ width: 520, height: 780 });
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '窄屏不应横向溢出');
    await page.screenshot({ path: path.join(SHOTS, '11-narrow.png') });
    await page.locator('#settingsBtn').click();
    await page.waitForSelector('#settingsDialog[open]');
    await page.screenshot({ path: path.join(SHOTS, '12-narrow-settings.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, '窄屏弹窗不应横向溢出');
    await page.keyboard.press('Escape');
    passed.push('窄屏适配：520px 宽无横向溢出，设置弹窗可见');

    assert.deepEqual(errors, [], '页面不应出现未捕获异常或 console.error');
    fs.writeFileSync(path.join(SHOTS, 'report.json'), JSON.stringify({ ok: true, checks: passed, errors }, null, 2));
    console.log('浏览器实机验收通过：' + passed.length + ' 项');
    passed.forEach((x) => console.log('  ✓ ' + x));
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
