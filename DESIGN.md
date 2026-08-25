# 投研 AI 助手 Demo 方案

## 核心决策

- **纯静态前端，零构建**：既然接口和 AI 全部本地 mock，就不起 Node 服务。"服务端"逻辑（agent 编排、mock 接口）作为独立 JS 模块跑在浏览器里，模块边界就是未来真实前后端的分界线，换真后端只替换 transport 层。
- **流式与中断**：mock LLM 用 async generator 逐 token 产出事件流，UI 用 `for await` 消费（与消费真实 fetch stream 的代码同构），`AbortController` 实现生成中断。
- **表格组件**：下载 Grid.js（通用表格组件，自带排序）到 `vendor/`；图表用 ECharts（折线/柱状），均本地文件，演示时不依赖网络。下载失败则回退 CDN 链接。

## 一、数据类型分析（回答会生成什么）

**财务数据是一个三维立方体：公司 x 报告期(8 个季度) x 指标**。指标维度分组：

- 规模类：营业收入、净利润（亿元）
- 盈利质量：毛利率、净利率、ROE（%）
- 成长类：营收同比、净利同比（%）

**行情数据**：公司 x 交易日 x {开高低收、成交量}；派生指标：区间涨跌幅、归一化净值曲线（多公司可比）。

**表格 = 立方体的二维投影**：对比场景取 行=报告期、列=公司x指标（如"宁德-营收、比亚迪-营收、宁德-毛利率…"）。

**回答的结构化协议（三类 block，前端按类型渲染卡片）**：

```js
{ type: 'summary', text: '结论摘要…' }
{ type: 'table', title, columns: [...], rows: [[...]] }
{ type: 'chart', chartType: 'line'|'bar', title, xAxis: [...], series: [{name, data}] }
```

## 二、工具调用流程（模型不编数据）

```mermaid
flowchart TD
    userQ[用户提问] --> plan1["Mock LLM 规划阶段：词典解析公司/指标/时间范围"]
    plan1 -->|"tool_calls JSON"| executor["执行器：并发调 mock 接口"]
    executor -->|"quote / financials"| mockApi["mock API（延迟/超时/429 注入）"]
    mockApi -->|"tool_results"| gen["Mock LLM 生成阶段"]
    gen -->|"流式 delta + blocks"| ui["前端渲染：摘要/表格/图表卡片"]
    executor -.->|"超时重试 / 429 退避"| executor
```

事件流协议（SSE 语义的本地模拟）：`status` -> `tool_call` -> `tool_result` -> `delta`(逐 token 摘要) -> `blocks`(表格+图表 JSON) -> `done` / `error`。

意图解析用关键词词典（公司名到 symbol、"营收/毛利率/净利润/股价"到指标、"近一年/近 N 季度"到区间），解析不出公司时流式回复澄清引导，不瞎调工具。

## 三、Mock 接口与数据

- `mockApi.financials(symbol)`：内置宁德时代、比亚迪（可加茅台、隆基）各 8 季度拟真数据（营收、净利、毛利率等，数量级贴近真实）。
- `mockApi.quote(symbol, from, to)`：种子随机游走生成约 250 个交易日日线，同一 symbol 结果稳定。
- 故障注入开关（页面顶部 debug 面板 3 个 checkbox，演示健壮性用）：强制超时、强制限流、强制非法 JSON。
- 限流规则：滑动窗口 10 秒内超 4 次请求返回 `429 + retryAfter`。

## 四、健壮性（三条路径 + 兜底）

1. **模型返回非法 JSON**：`blocks` 事件解析 try/catch，降级展示原始文本 + "重新生成"按钮。
2. **接口超时**：`Promise.race` 3 秒超时，自动重试 1 次，仍失败则输出错误卡片（可点重试），已获取的部分数据照常回答。
3. **限流 429**：按 `retryAfter` 退避自动重试，状态行倒计时提示"触发限流，N 秒后重试"。
4. 中断：停止按钮 abort 当前流，消息标记"已中断"，输入框立即恢复可用。

## 五、会话持久化

`localStorage` 存消息数组（含 blocks JSON），刷新后重放渲染（图表/表格由存储的 spec 重建）；提供"清空会话"按钮。

## 六、文件结构与时间分配

```
ai-research-assistant/
├── index.html
├── css/style.css        # 深色金融风、卡片布局
├── js/
│   ├── mockData.js      # 公司字典 + 财务/行情数据生成
│   ├── mockApi.js       # 两个接口模拟 + 延迟/故障注入
│   ├── agent.js         # 意图解析、执行器(超时/退避)、事件流生成
│   ├── render.js        # 消息 DOM + 三类卡片渲染(Grid.js/ECharts)
│   └── app.js           # 主循环、中断、持久化、debug 面板
└── vendor/              # gridjs / echarts 本地文件
```

UI：单栏聊天（头部标题 + debug 开关 + 清空会话；消息区；底部输入框 + 发送/停止按钮），附 2-3 个建议问题 chips 一键演示。

时间分配（30 分钟）：骨架+vendor 5 分钟；mock 数据接口 7 分钟；agent 事件流+中断 8 分钟；渲染+持久化 6 分钟；三类故障联调与收尾 4 分钟。

---

## 附：实际落地与文档的差异（按 demo 要求简化）

- **不做自动恢复**：超时 / 429 不自动重试，直接出错误卡片并提示手动重试（保持最低完成度）。
- **财务指标精简**：只保留营收、净利润、毛利率、净利率；未实现同比、ROE。
- **公司范围**：仅内置宁德时代（300750）、比亚迪（002594）。
- 其余结构（事件流协议、三类卡片、持久化、debug 面板）与本文档一致。
