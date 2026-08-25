// 意图解析 + 工具执行 + 流式事件生成（async generator）
// 事件类型: status | tool_call | tool_result | delta | blocks | error | done

const METRICS = [
  { key: 'revenue', label: '营收(亿)', match: ['营收', '收入', '营业收入'] },
  { key: 'netProfit', label: '净利润(亿)', match: ['净利', '利润'] },
  { key: 'grossMargin', label: '毛利率(%)', match: ['毛利'] },
  { key: 'netMargin', label: '净利率(%)', match: ['净利率'] },
];

function parseIntent(text) {
  const symbols = [];
  for (const [sym, c] of Object.entries(COMPANIES)) {
    if (c.aliases.some(a => text.includes(a))) symbols.push(sym);
  }
  const wantQuote = /股价|走势|行情|涨跌/.test(text);
  let metrics = METRICS.filter(m => m.match.some(k => text.includes(k)));
  if (!wantQuote && metrics.length === 0) metrics = [METRICS[0], METRICS[2]]; // 默认营收+毛利率
  return { symbols, wantQuote, metrics };
}

// 3s 超时包装
function withTimeout(promise, ms = 3000) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
}

async function* runAgent(text, flags, signal) {
  const intent = parseIntent(text);

  if (intent.symbols.length === 0) {
    yield { type: 'delta', text: '未能识别到公司名称。请在问题中包含「宁德时代」或「比亚迪」，例如：对比宁德时代和比亚迪近一年的营收。' };
    yield { type: 'done' };
    return;
  }

  yield { type: 'status', text: '正在规划需要调用的数据接口…' };
  await new Promise(r => setTimeout(r, 400));

  // 组装工具调用
  const calls = [];
  for (const sym of intent.symbols) {
    if (intent.wantQuote) {
      calls.push({ tool: 'quote', symbol: sym, path: `api/quote?symbol=${sym}&from=2024-11&to=2025-11` });
    } else {
      calls.push({ tool: 'financials', symbol: sym, path: `api/financials?symbol=${sym}` });
    }
  }

  const results = {};
  for (const call of calls) {
    if (signal.aborted) return;
    yield { type: 'tool_call', text: `调用 GET /${call.path}` };
    try {
      const res = await withTimeout(mockFetch(call.path, flags));
      if (res.status === 429) {
        yield { type: 'error', text: `接口限流(429)，请 ${res.retryAfter}s 后重试。已停止本次生成。` };
        yield { type: 'done' };
        return;
      }
      if (res.raw !== undefined) {
        // 模拟模型/接口返回非法 JSON
        try { JSON.parse(res.raw); }
        catch (e) {
          yield { type: 'error', text: '数据解析失败：接口返回了非法 JSON。', raw: res.raw };
          yield { type: 'done' };
          return;
        }
      }
      if (res.status !== 200) {
        yield { type: 'error', text: `接口错误(${res.status})：${res.error || '未知错误'}` };
        yield { type: 'done' };
        return;
      }
      results[call.symbol] = res.data;
      yield { type: 'tool_result', text: `← ${COMPANIES[call.symbol].name} 返回 ${res.data.length} 条记录` };
    } catch (e) {
      yield { type: 'error', text: '接口超时（>3s）：请检查网络或关闭「模拟超时」后重试。' };
      yield { type: 'done' };
      return;
    }
  }

  yield { type: 'status', text: '数据就绪，正在生成分析…' };

  // 生成 blocks
  const blocks = intent.wantQuote
    ? buildQuoteBlocks(intent, results)
    : buildFinancialBlocks(intent, results);

  // 流式打字摘要
  const summary = blocks.find(b => b.type === 'summary').text;
  let acc = '';
  for (const ch of summary) {
    if (signal.aborted) return;
    acc += ch;
    yield { type: 'delta', text: ch };
    await new Promise(r => setTimeout(r, 12));
  }

  yield { type: 'blocks', blocks: blocks.filter(b => b.type !== 'summary') };
  yield { type: 'done' };
}

function buildFinancialBlocks(intent, results) {
  const syms = intent.symbols;
  const periods = FINANCIALS[syms[0]].map(r => r.period);
  const metrics = intent.metrics;

  // 表格：行=季度，列=公司x指标
  const columns = ['报告期'];
  syms.forEach(s => metrics.forEach(m => columns.push(`${COMPANIES[s].name}-${m.label}`)));
  const rows = periods.map((p, i) => {
    const row = [p];
    syms.forEach(s => metrics.forEach(m => row.push(FINANCIALS[s][i][m.key])));
    return row;
  });

  // 图表：取第一个指标做对比折线
  const m0 = metrics[0];
  const series = syms.map(s => ({
    name: `${COMPANIES[s].name}-${m0.label}`,
    data: FINANCIALS[s].map(r => r[m0.key]),
  }));

  // 摘要
  const last = FINANCIALS[syms[0]].length - 1;
  const parts = syms.map(s => {
    const d = FINANCIALS[s][last];
    return `${COMPANIES[s].name}最新季度营收 ${d.revenue} 亿、毛利率 ${d.grossMargin}%`;
  });
  const summary = `根据近 8 个季度数据：${parts.join('；')}。${syms.length > 1 ? '整体看，两家在营收规模与盈利能力上呈现明显差异，详见下表与图表。' : ''}`;

  return [
    { type: 'summary', text: summary },
    { type: 'table', title: '财务指标对比（近 8 季度）', columns, rows },
    { type: 'chart', chartType: 'line', title: `${m0.label} 走势对比`, xAxis: periods, series },
  ];
}

function buildQuoteBlocks(intent, results) {
  const syms = intent.symbols;
  const xAxis = results[syms[0]].map(d => d.date);
  const series = syms.map(s => ({ name: COMPANIES[s].name, data: results[s].map(d => d.close) }));

  // 表格：区间涨跌幅摘要
  const columns = ['公司', '期初', '期末', '区间涨跌幅(%)'];
  const rows = syms.map(s => {
    const arr = results[s];
    const chg = ((arr[arr.length - 1].close - arr[0].close) / arr[0].close * 100).toFixed(2);
    return [COMPANIES[s].name, arr[0].close, arr[arr.length - 1].close, chg];
  });

  const summary = `近一年行情：${rows.map(r => `${r[0]}区间涨跌 ${r[3]}%`).join('；')}。下图为收盘价走势。`;

  return [
    { type: 'summary', text: summary },
    { type: 'table', title: '行情区间统计', columns, rows },
    { type: 'chart', chartType: 'line', title: '收盘价走势', xAxis, series },
  ];
}
