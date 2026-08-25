// 两个 mock 接口：延迟 + 故障注入（超时 / 429 限流 / 非法JSON）
const _reqLog = []; // 限流滑动窗口

function _rateLimited() {
  const now = Date.now();
  while (_reqLog.length && now - _reqLog[0] > 10000) _reqLog.shift();
  _reqLog.push(now);
  return _reqLog.length > 4;
}

function _delay(ms) { return new Promise(r => setTimeout(r, ms)); }

// flags: { timeout, ratelimit, badjson } 来自 debug 面板
async function mockFetch(path, flags = {}) {
  await _delay(400 + Math.random() * 500);

  if (flags.timeout) { await _delay(8000); }          // 触发上层 3s 超时
  if (flags.ratelimit || _rateLimited()) {
    return { status: 429, retryAfter: 3, error: 'Too Many Requests' };
  }
  if (flags.badjson) { return { status: 200, raw: '{ 结论: 这不是合法JSON,,, }' }; }

  const url = new URL('http://x/' + path);
  const params = url.searchParams;

  if (url.pathname === '/api/financials') {
    const sym = params.get('symbol');
    if (!FINANCIALS[sym]) return { status: 404, error: 'symbol not found' };
    return { status: 200, data: FINANCIALS[sym] };
  }
  if (url.pathname === '/api/quote') {
    const sym = params.get('symbol');
    return { status: 200, data: genQuote(sym) };
  }
  return { status: 404, error: 'unknown endpoint' };
}
