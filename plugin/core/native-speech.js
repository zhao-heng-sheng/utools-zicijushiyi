// Windows 原生语音后备：把页面提供的纯文本交给系统已安装的 SAPI 语音朗读。
// 只向 PowerShell 传固定脚本与经 Base64 编码的 stdin；不拼接用户文本到命令行。
const { spawn } = require('child_process');

const MAX_SPEECH_TEXT_LENGTH = 12000;
const PS_SCRIPT = "$ErrorActionPreference = 'Stop'\n$ProgressPreference = 'SilentlyContinue'\nAdd-Type -AssemblyName System.Speech\n$data = [Console]::In.ReadToEnd().Trim()\nif ([string]::IsNullOrEmpty($data)) { throw 'No speech text' }\n$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($data))\nif ([string]::IsNullOrWhiteSpace($text)) { throw 'No speech text' }\n$lang = $env:ZCJ_SPEECH_LANG\n$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer\ntry {\n  $voices = @($speaker.GetInstalledVoices() | Where-Object { $_.Enabled })\n  $primary = ($lang -split '-')[0]\n  $exact = @($voices | Where-Object { $_.VoiceInfo.Culture.Name -ieq $lang })\n  $related = @($voices | Where-Object { $_.VoiceInfo.Culture.Name -like ($primary + '-*') })\n  if ($exact.Count -gt 0) { $selected = $exact[0] } elseif ($related.Count -gt 0) { $selected = $related[0] } else { $selected = $null }\n  if ($null -eq $selected) { throw ('No installed voice for ' + $lang) }\n  $speaker.SelectVoice($selected.VoiceInfo.Name)\n  $speaker.Rate = 0\n  $speaker.Volume = 100\n  $speaker.Speak($text)\n} finally {\n  $speaker.Dispose()\n}";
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

  function speak(raw, rawLanguage) {
    stop();
    const text = String(raw == null ? '' : raw).trim();
    const lang = normalizeLanguage(rawLanguage);
    if (!text) return Promise.resolve({ ok: false, code: 'empty' });
    if (text.length > MAX_SPEECH_TEXT_LENGTH) return Promise.resolve({ ok: false, code: 'too-long' });
    if (platform !== 'win32') return Promise.resolve({ ok: false, code: 'unsupported' });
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
        proc.stdin.end(Buffer.from(text, 'utf8').toString('base64'));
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

module.exports = { createNativeSpeech, normalizeLanguage, MAX_SPEECH_TEXT_LENGTH, PS_SCRIPT };
