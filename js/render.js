// DOM 渲染：消息、状态、工具行、三类卡片
const chatEl = document.getElementById('chat');

function scrollBottom() { chatEl.scrollTop = chatEl.scrollHeight; }

function addUserMsg(text) {
  const div = document.createElement('div');
  div.className = 'msg user';
  div.textContent = text;
  chatEl.appendChild(div);
  scrollBottom();
}

// 创建一条 assistant 消息容器，返回操作句柄
function createAssistantMsg() {
  const wrap = document.createElement('div');
  wrap.className = 'msg assistant';
  const status = document.createElement('div'); status.className = 'status'; status.hidden = true;
  const tools = document.createElement('div'); tools.className = 'tools';
  const summary = document.createElement('div'); summary.className = 'card summary'; summary.hidden = true;
  const summaryP = document.createElement('p'); summary.appendChild(summaryP);
  const cards = document.createElement('div');
  wrap.append(status, tools, summary, cards);
  chatEl.appendChild(wrap);
  scrollBottom();

  return {
    setStatus(t) { status.hidden = false; status.textContent = t; scrollBottom(); },
    addTool(type, t) {
      const line = document.createElement('div');
      line.className = 'tool-line ' + type;
      line.textContent = t;
      tools.appendChild(line);
      scrollBottom();
    },
    appendDelta(t) { summary.hidden = false; summaryP.textContent += t; scrollBottom(); },
    clearStatus() { status.hidden = true; },
    renderBlocks(blocks) { blocks.forEach(b => cards.appendChild(renderCard(b))); scrollBottom(); },
    renderError(text, raw) { cards.appendChild(renderError(text, raw)); scrollBottom(); },
    markAborted() { this.addTool('', '（已中断）'); },
  };
}

function renderCard(block) {
  if (block.type === 'table') return renderTable(block);
  if (block.type === 'chart') return renderChart(block);
  const d = document.createElement('div');
  d.className = 'card';
  d.textContent = JSON.stringify(block);
  return d;
}

function renderTable(block) {
  const card = document.createElement('div');
  card.className = 'card table-card';
  const h = document.createElement('h3'); h.textContent = block.title; card.appendChild(h);
  const mount = document.createElement('div'); card.appendChild(mount);
  new gridjs.Grid({
    columns: block.columns,
    data: block.rows,
    sort: true,
    style: { table: { 'font-size': '13px' } },
  }).render(mount);
  return card;
}

function renderChart(block) {
  const card = document.createElement('div');
  card.className = 'card chart-card';
  const h = document.createElement('h3'); h.textContent = block.title; card.appendChild(h);
  const mount = document.createElement('div'); mount.className = 'chart-mount'; card.appendChild(mount);
  // 延迟到入 DOM 后再初始化，保证宽高
  setTimeout(() => {
    const chart = echarts.init(mount, 'dark');
    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      legend: { textStyle: { color: '#9aa4b2' } },
      grid: { left: 50, right: 20, top: 40, bottom: 40 },
      xAxis: { type: 'category', data: block.xAxis, axisLabel: { color: '#7d8794' } },
      yAxis: { type: 'value', axisLabel: { color: '#7d8794' } },
      series: block.series.map(s => ({
        name: s.name, type: block.chartType, data: s.data, smooth: true, showSymbol: false,
      })),
    });
  }, 0);
  return card;
}

function renderError(text, raw) {
  const card = document.createElement('div');
  card.className = 'card error';
  const h = document.createElement('h3'); h.textContent = '出错了'; card.appendChild(h);
  const p = document.createElement('p'); p.textContent = text; card.appendChild(p);
  if (raw) { const pre = document.createElement('pre'); pre.textContent = raw; card.appendChild(pre); }
  return card;
}
