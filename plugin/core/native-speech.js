// Windows 原生语音后备：把页面提供的纯文本交给系统已安装的 SAPI 语音朗读。
// 页面显示的注音（包括审音后逐字对齐的读音）先转成 SAPI 音素再经 SSML 朗读，避免引擎按自己的词典误选多音字读音。
// 只向 PowerShell 传固定脚本与经 Base64 编码的 stdin；不拼接用户文本到命令行。
const { spawn } = require('child_process');

const MAX_SPEECH_TEXT_LENGTH = 12000;
const HAN_CHAR = /\p{Script=Han}/u;

// Microsoft Speech API 5.4 中文音素表的全部 408 个合法音节（单韵母 ü 记作 v，如 lv、nv；üe 记作 ue，如 lue、nue）。
const SAPI_SYLLABLES = new Set(`
a ai an ang ao ba bai ban bang bao bei ben beng bi
bian biao bie bin bing bo bu ca cai can cang cao ce cen
ceng cha chai chan chang chao che chen cheng chi chong chou chu chuai
chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da
dai dan dang dao de dei den deng di dia dian diao die ding
diu dong dou du duan dui dun duo e ei en er fa fan
fang fei fen feng fo fou fu ga gai gan gang gao ge gei
gen geng gong gou gu gua guai guan guang gui gun guo ha hai
han hang hao he hei hen heng hong hou hu hua huai huan huang
hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju
juan jue jun ka kai kan kang kao ke kei ken keng kong kou
ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le
lei leng li lia lian liang liao lie lin ling liu lo long lou
lu luan lue lun luo lv ma mai man mang mao me mei men
meng mi mian miao mie min ming miu mo mou mu na nai nan
nang nao ne nei nen neng ni nian niang niao nie nin ning niu
nong nou nu nuan nue nuo nv o ou pa pai pan pang pao
pei pen peng pi pian piao pie pin ping po pou pu qi qia
qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang
rao re ren reng ri rong rou ru ruan rui run ruo sa sai
san sang sao se sen seng sha shai shan shang shao she shei shen
sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou
su suan sui sun suo ta tai tan tang tao te tei teng ti
tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan
wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing
xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying
yo yong you yu yuan yue yun za zai zan zang zao ze zei
zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou
zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui
zun zuo
`.trim().split(/\s+/));

// 带调拼音 -> SAPI 拼写与声调 1-5。未标调的音节按轻声 5 处理；SAPI 表外的读音（如 ń、ê、儿化）返回空并回退原文朗读。
const PINYIN_TONE_MARKS = {
  'ā': ['a', '1'], 'á': ['a', '2'], 'ǎ': ['a', '3'], 'à': ['a', '4'],
  'ē': ['e', '1'], 'é': ['e', '2'], 'ě': ['e', '3'], 'è': ['e', '4'],
  'ī': ['i', '1'], 'í': ['i', '2'], 'ǐ': ['i', '3'], 'ì': ['i', '4'],
  'ō': ['o', '1'], 'ó': ['o', '2'], 'ǒ': ['o', '3'], 'ò': ['o', '4'],
  'ū': ['u', '1'], 'ú': ['u', '2'], 'ǔ': ['u', '3'], 'ù': ['u', '4'],
  'ǖ': ['v', '1'], 'ǘ': ['v', '2'], 'ǚ': ['v', '3'], 'ǜ': ['v', '4'],
};

function toSapiSyllable(raw) {
  const token = String(raw == null ? '' : raw).normalize('NFC').trim();
  if (!token || /\s/.test(token)) return '';
  let base = '';
  let tone = '';
  for (const ch of token.toLowerCase()) {
    const marked = PINYIN_TONE_MARKS[ch];
    if (marked) {
      if (tone) return '';
      base += marked[0];
      tone = marked[1];
    } else if (ch === 'ü') {
      base += 'v';
    } else if (ch >= 'a' && ch <= 'z') {
      base += ch;
    } else {
      return '';
    }
  }
  // 只有单韵母 ü 写成 v；SAPI 表没有 lve/nve，略、虐的韵母按 lue、nue 记。
  if (base.endsWith('ve')) base = base.slice(0, -2) + 'ue';
  if (!SAPI_SYLLABLES.has(base)) return '';
  return base + ' ' + (tone || '5');
}

function toSapiPhonemes(text, rawPinyin) {
  const source = String(text == null ? '' : text).trim();
  const chars = Array.from(source);
  if (!chars.length || chars.length > MAX_SPEECH_TEXT_LENGTH) return '';
  for (const ch of chars) if (!HAN_CHAR.test(ch)) return '';
  const reading = String(rawPinyin == null ? '' : rawPinyin).normalize('NFC').trim();
  if (!reading) return '';
  const tokens = reading.split(/\s+/);
  if (tokens.length !== chars.length) return '';
  const parts = [];
  for (const token of tokens) {
    const syllable = toSapiSyllable(token);
    if (!syllable) return '';
    parts.push(syllable);
  }
  return parts.join(' ');
}

// 把逐字读音覆盖到带标点、拉丁字母或数字的整段原文。readings 只列汉字，须与原文汉字一一对应；
// 没有读音或读音不受支持的汉字仍保留在普通文本片段里，让系统按整段语境处理。
function toSapiSpeechSegments(rawText, rawReadings) {
  const text = String(rawText == null ? '' : rawText);
  const chars = Array.from(text);
  if (!chars.length || !Array.isArray(rawReadings)) return [];
  if (rawReadings.length !== chars.filter((ch) => HAN_CHAR.test(ch)).length) return [];
  const segments = [];
  let plain = '';
  let readingIndex = 0;
  let voiced = false;
  const flush = () => {
    if (plain) segments.push({ text: plain, ph: '' });
    plain = '';
  };
  for (const ch of chars) {
    if (!HAN_CHAR.test(ch)) {
      plain += ch;
      continue;
    }
    const rawReading = rawReadings[readingIndex++];
    const ph = typeof rawReading === 'string' ? toSapiSyllable(rawReading) : '';
    if (ph) {
      flush();
      segments.push({ text: ch, ph });
      voiced = true;
    } else {
      plain += ch;
    }
  }
  flush();
  return voiced ? segments : [];
}

const PS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "Add-Type -AssemblyName System.Speech",
  "$data = [Console]::In.ReadToEnd().Trim()",
  "if ([string]::IsNullOrEmpty($data)) { throw 'No speech text' }",
  "$json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($data))",
  "$request = $json | ConvertFrom-Json",
  "$text = [string]$request.text",
  "$phonemes = [string]$request.phonemes",
  "if ([string]::IsNullOrWhiteSpace($text)) { throw 'No speech text' }",
  "$lang = $env:ZCJ_SPEECH_LANG",
  "$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer",
  "$segments = @($request.segments | Where-Object { $null -ne $_ })",
  "try {",
  "  $voices = @($speaker.GetInstalledVoices() | Where-Object { $_.Enabled })",
  "  $primary = ($lang -split '-')[0]",
  "  $exact = @($voices | Where-Object { $_.VoiceInfo.Culture.Name -ieq $lang })",
  "  $related = @($voices | Where-Object { $_.VoiceInfo.Culture.Name -like ($primary + '-*') })",
  "  if ($exact.Count -gt 0) { $selected = $exact[0] } elseif ($related.Count -gt 0) { $selected = $related[0] } else { $selected = $null }",
  "  if ($null -eq $selected) { throw ('No installed voice for ' + $lang) }",
  "  $speaker.SelectVoice($selected.VoiceInfo.Name)",
  "  $speaker.Rate = 0",
  "  $speaker.Volume = 100",
  "  if ($lang -eq 'zh-CN' -and $segments.Count -gt 0) {",
  "    $ssml = '<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"zh-CN\">'",
  "    foreach ($segment in $segments) {",
  "      $segmentText = [string]$segment.text",
  "      $segmentPh = [string]$segment.ph",
  "      if ([string]::IsNullOrEmpty($segmentText)) { continue }",
  "      $escapedSegment = [System.Security.SecurityElement]::Escape($segmentText)",
  "      if ($segmentPh -match '^[a-z]+ [1-5]$') {",
  "        $ssml += '<phoneme alphabet=\"sapi\" ph=\"' + $segmentPh + '\">' + $escapedSegment + '</phoneme>'",
  "      } else {",
  "        $ssml += $escapedSegment",
  "      }",
  "    }",
  "    $ssml += '</speak>'",
  "    try { $speaker.SpeakSsml($ssml) } catch { $speaker.Speak($text) }",
  "  } elseif ($lang -eq 'zh-CN' -and $phonemes -notmatch '^[a-z]+ [1-5]( [a-z]+ [1-5])*$') {",
  "    $speaker.Speak($text)",
  "  } elseif ($lang -eq 'zh-CN' -and -not [string]::IsNullOrEmpty($phonemes)) {",
  "    $escaped = [System.Security.SecurityElement]::Escape($text)",
  "    $ssml = '<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"zh-CN\"><phoneme alphabet=\"sapi\" ph=\"' + $phonemes + '\">' + $escaped + '</phoneme></speak>'",
  "    try { $speaker.SpeakSsml($ssml) } catch { $speaker.Speak($text) }",
  "  } else {",
  "    $speaker.Speak($text)",
  "  }",
  "} finally {",
  "  $speaker.Dispose()",
  "}"
].join('\n');
const PS_ENCODED = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');

function normalizeLanguage(value) {
  return /^en(?:-|$)/i.test(String(value || '').trim()) ? 'en-US' : 'zh-CN';
}

function createNativeSpeech(options) {
  const opts = options || {};
  const spawnFn = typeof opts.spawn === 'function' ? opts.spawn : spawn;
  const platform = opts.platform || process.platform;
  const env = opts.env || process.env;
  const command = opts.command || (env.SystemRoot ? env.SystemRoot + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' : 'powershell.exe');
  let child = null;
  let pending = null;
  let generation = 0;

  function settle(gen, result) {
    if (gen !== generation || !pending) return;
    const resolve = pending.resolve;
    pending = null;
    resolve(result);
  }

  function stop() {
    generation += 1;
    const running = child;
    child = null;
    if (running) {
      try { running.kill(); } catch (_) {}
    }
    if (pending) {
      const resolve = pending.resolve;
      pending = null;
      resolve({ ok: true, cancelled: true });
    }
  }

  function speak(raw, rawLanguage, rawPinyin, rawReadings) {
    stop();
    const text = String(raw == null ? '' : raw).trim();
    const lang = normalizeLanguage(rawLanguage);
    if (!text) return Promise.resolve({ ok: false, code: 'empty' });
    if (text.length > MAX_SPEECH_TEXT_LENGTH) return Promise.resolve({ ok: false, code: 'too-long' });
    if (platform !== 'win32') return Promise.resolve({ ok: false, code: 'unsupported' });
    const segments = lang === 'zh-CN' ? toSapiSpeechSegments(text, rawReadings) : [];
    const phonemes = lang === 'zh-CN' && !segments.length ? toSapiPhonemes(text, rawPinyin) : '';
    const gen = generation;
    return new Promise((resolve) => {
      pending = { resolve, gen };
      let proc = null;
      try {
        proc = spawnFn(command, ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', PS_ENCODED], {
          windowsHide: true,
          stdio: ['pipe', 'ignore', 'ignore'],
          env: Object.assign({}, env, { ZCJ_SPEECH_LANG: lang }),
        });
      } catch (_) {
        settle(gen, { ok: false, code: 'spawn-failed' });
        return;
      }
      if (!proc || !proc.stdin || typeof proc.on !== 'function') {
        try { if (proc && typeof proc.kill === 'function') proc.kill(); } catch (_) {}
        settle(gen, { ok: false, code: 'spawn-failed' });
        return;
      }
      child = proc;
      proc.on('error', () => {
        if (gen !== generation) return;
        if (child === proc) child = null;
        settle(gen, { ok: false, code: 'spawn-failed' });
      });
      proc.on('exit', (code, signal) => {
        if (gen !== generation) return;
        if (child === proc) child = null;
        if (signal) settle(gen, { ok: true, cancelled: true });
        else settle(gen, code === 0 ? { ok: true } : { ok: false, code: 'voice-failed' });
      });
      try {
        if (typeof proc.stdin.on === 'function') proc.stdin.on('error', () => {});
        const payload = JSON.stringify(segments.length ? { text, phonemes: '', segments } : { text, phonemes });
        proc.stdin.end(Buffer.from(payload, 'utf8').toString('base64'));
      } catch (_) {
        try { if (typeof proc.kill === 'function') proc.kill(); } catch (_) {}
        if (gen === generation) {
          if (child === proc) child = null;
          settle(gen, { ok: false, code: 'spawn-failed' });
        }
      }
    });
  }

  return { speak, stop };
}

module.exports = { createNativeSpeech, normalizeLanguage, toSapiPhonemes, toSapiSpeechSegments, toSapiSyllable, MAX_SPEECH_TEXT_LENGTH, PS_SCRIPT };
