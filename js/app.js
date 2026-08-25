// 主循环：发送 / 中断 / 持久化 / debug 面板
const input = document.getElementById('input');
const btnSend = document.getElementById('btn-send');
const btnStop = document.getElementById('btn-stop');
const btnClear = document.getElementById('btn-clear');
const STORE_KEY = 'ir_chat_v1';

let controller = null;
let history = []; // { role, text, blocks?, error? }

function getFlags() {
  return {
    timeout: document.getElementById('dbg-timeout').checked,
    ratelimit: document.getElementById('dbg-ratelimit').checked,
    badjson: document.getElementById('dbg-badjson').checked,
  };
}

function save() { localStorage.setItem(STORE_KEY, JSON.stringify(history)); }

function setBusy(busy) {
  btnSend.disabled = busy;
  input.disabled = busy;
  btnStop.hidden = !busy;
  if (!busy) input.focus();
}

async function send(text) {
  text = (text || '').trim();
  if (!text) return;

  addUserMsg(text);
  history.push({ role: 'user', text });
  input.value = '';
  save();

  const ui = createAssistantMsg();
  const record = { role: 'assistant', text: '', blocks: [] };
  controller = new AbortController();
  setBusy(true);

  try {
    for await (const ev of runAgent(text, getFlags(), controller.signal)) {
      if (controller.signal.aborted) break;
      switch (ev.type) {
        case 'status': ui.setStatus(ev.text); break;
        case 'tool_call': ui.addTool('tool_call', ev.text); break;
        case 'tool_result': ui.addTool('tool_result', ev.text); break;
        case 'delta': ui.appendDelta(ev.text); record.text += ev.text; break;
        case 'blocks': ui.clearStatus(); ui.renderBlocks(ev.blocks); record.blocks = ev.blocks; break;
        case 'error': ui.clearStatus(); ui.renderError(ev.text, ev.raw); record.error = { text: ev.text, raw: ev.raw }; break;
        case 'done': ui.clearStatus(); break;
      }
    }
  } catch (e) {
    ui.renderError('生成过程发生异常：' + e.message);
    record.error = { text: e.message };
  }

  if (controller.signal.aborted) { ui.markAborted(); record.aborted = true; }
  history.push(record);
  save();
  controller = null;
  setBusy(false);
}

// 刷新后重放历史
function replay() {
  try {
    history = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
  } catch { history = []; }
  for (const m of history) {
    if (m.role === 'user') { addUserMsg(m.text); continue; }
    const ui = createAssistantMsg();
    if (m.text) ui.appendDelta(m.text);
    if (m.blocks && m.blocks.length) ui.renderBlocks(m.blocks);
    if (m.error) ui.renderError(m.error.text, m.error.raw);
    if (m.aborted) ui.markAborted();
  }
}

btnSend.addEventListener('click', () => send(input.value));
input.addEventListener('keydown', e => { if (e.key === 'Enter') send(input.value); });
btnStop.addEventListener('click', () => { if (controller) controller.abort(); });
btnClear.addEventListener('click', () => {
  localStorage.removeItem(STORE_KEY);
  history = [];
  chatEl.innerHTML = '';
});
document.querySelectorAll('.chip').forEach(c =>
  c.addEventListener('click', () => send(c.textContent)));

replay();
input.focus();
