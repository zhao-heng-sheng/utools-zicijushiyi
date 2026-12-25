// 公共词典通道：汉典优先，萌典补充；缓存 + 超时 + 容错。
const { parseZdic, zdicUrl } = require('./adapter-zdic.js');
const { parseMoedict, convertCN2T } = require('./adapter-moedict.js');
const ZDIC_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', 'Accept': 'text/html,application/xhtml+xml' };
const MOE_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', 'Accept': 'application/json,text/plain,*/*' };
function createDictionaryClient(options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const timeoutMs = opts.timeoutMs || 6500;
  const cache = new Map();
  const inflight = new Map();
  function memorize(key, factory, keep) {
    if (cache.has(key)) { const val = cache.get(key); cache.delete(key); cache.set(key, val); return Promise.resolve(val); }
    if (inflight.has(key)) return inflight.get(key);
    const promise = (async () => {
      try { const val = await factory(); if (!keep || keep(val)) { cache.set(key, val); while (cache.size > 200) cache.delete(cache.keys().next().value); } return val; }
      finally { inflight.delete(key); }
    })();
    inflight.set(key, promise); return promise;
  }
  async function getText(url, headers) {
    if (!fetchImpl) throw new Error('当前环境不支持网络请求');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { method: 'GET', headers, signal: controller.signal });
      if (res.status === 404) return { status: 404, text: '' };
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return { status: res.status, text: await res.text() };
    } catch (err) {
      if (err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')))) throw new Error('请求超时');
      throw err;
    } finally { clearTimeout(timer); }
  }
  async function lookupZdic(term) {
    return memorize('z:' + term, async () => {
      try {
        const res = await getText(zdicUrl(term), ZDIC_HEADERS);
        if (res.status === 404) return { status: 'not-found', entry: null };
        const entry = parseZdic(res.text, term);
        return entry ? { status: 'found', entry } : { status: 'not-found', entry: null };
      } catch (err) { return { status: 'error', entry: null, message: String(err && err.message || err).slice(0, 160) }; }
    }, (val) => val.status !== 'error');
  }
  async function lookupMoedict(term) {
    const traditional = convertCN2T(term);
    return memorize('m:' + traditional, async () => {
      try {
        const url = 'https://www.moedict.tw/uni/' + encodeURIComponent(traditional) + '.json';
        const res = await getText(url, MOE_HEADERS);
        if (res.status === 404) return { status: 'not-found', entry: null };
        let data; try { data = JSON.parse(res.text); } catch (_) { return { status: 'error', entry: null, message: '返回内容无法解析' }; }
        const entry = parseMoedict(data, traditional);
        return entry ? { status: 'found', entry } : { status: 'not-found', entry: null };
      } catch (err) { return { status: 'error', entry: null, message: String(err && err.message || err).slice(0, 160) }; }
    }, (val) => val.status !== 'error');
  }
  async function lookup(term) {
    return memorize('both:' + term, async () => {
      const [z, m] = await Promise.all([lookupZdic(term), lookupMoedict(term)]);
      const primary = z.entry || m.entry || null;
      const secondary = z.entry ? m.entry : null;
      let notice = '';
      if (primary && primary.source === 'moedict') notice = z.status === 'error' ? '汉典暂时没有回应，已采用萌典的释义。' : '汉典未收录这条，已由萌典补充。';
      else if (primary && z.entry && m.entry && z.entry.kind === 'char' && !z.entry.readings.some((r) => r.pinyin)) notice = '汉典读音不完整，可对照萌典。';
      const reason = primary ? null : (z.status === 'error' || m.status === 'error' ? 'unavailable' : 'miss');
      // 只有两个通道都明确答复未收录才是「确认未收录」；任一通道异常都不能据此请求语义审音。
      const confirmedMiss = !primary && z.status === 'not-found' && m.status === 'not-found';
      return { found: !!primary, primary, secondary, statuses: { zdic: z.status, moedict: m.status }, notice, reason, confirmedMiss };
    }, (val) => !(val && val.reason === 'unavailable'));
  }
  function clearCache() { cache.clear(); inflight.clear(); }
  return { lookup, lookupZdic, lookupMoedict, clearCache };
}
module.exports = { createDictionaryClient, zdicUrl };
