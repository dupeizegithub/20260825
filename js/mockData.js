// 公司字典 + 财务/行情数据（全部本地 mock）
const COMPANIES = {
  '300750': { name: '宁德时代', aliases: ['宁德时代', '宁德', 'CATL'] },
  '002594': { name: '比亚迪', aliases: ['比亚迪', 'BYD'] },
};

// 别名 -> symbol
function resolveSymbol(text) {
  for (const [sym, c] of Object.entries(COMPANIES)) {
    if (c.aliases.some(a => text.includes(a))) return sym;
  }
  return null;
}

// 近 8 个季度财务数据（营收/净利:亿元，率:%）
const FINANCIALS = {
  '300750': [
    { period: '2023Q4', revenue: 1062, netProfit: 129, grossMargin: 22.9, netMargin: 12.1 },
    { period: '2024Q1', revenue: 797,  netProfit: 105, grossMargin: 26.4, netMargin: 13.2 },
    { period: '2024Q2', revenue: 870,  netProfit: 123, grossMargin: 26.5, netMargin: 14.1 },
    { period: '2024Q3', revenue: 923,  netProfit: 131, grossMargin: 31.2, netMargin: 14.2 },
    { period: '2024Q4', revenue: 1030, netProfit: 147, grossMargin: 25.9, netMargin: 14.3 },
    { period: '2025Q1', revenue: 847,  netProfit: 140, grossMargin: 24.4, netMargin: 16.5 },
    { period: '2025Q2', revenue: 941,  netProfit: 166, grossMargin: 25.1, netMargin: 17.6 },
    { period: '2025Q3', revenue: 1030, netProfit: 185, grossMargin: 25.5, netMargin: 17.9 },
  ],
  '002594': [
    { period: '2023Q4', revenue: 1800, netProfit: 87,  grossMargin: 19.0, netMargin: 4.8 },
    { period: '2024Q1', revenue: 1249, netProfit: 45,  grossMargin: 21.9, netMargin: 3.6 },
    { period: '2024Q2', revenue: 1762, netProfit: 91,  grossMargin: 18.7, netMargin: 5.2 },
    { period: '2024Q3', revenue: 2011, netProfit: 116, grossMargin: 21.9, netMargin: 5.8 },
    { period: '2024Q4', revenue: 2748, netProfit: 150, grossMargin: 17.0, netMargin: 5.5 },
    { period: '2025Q1', revenue: 1704, netProfit: 92,  grossMargin: 20.1, netMargin: 5.4 },
    { period: '2025Q2', revenue: 2007, netProfit: 64,  grossMargin: 16.3, netMargin: 3.2 },
    { period: '2025Q3', revenue: 1950, netProfit: 78,  grossMargin: 17.5, netMargin: 4.0 },
  ],
};

// 种子随机游走生成日线行情（同一 symbol 稳定）
function genQuote(symbol, days = 250) {
  const base = { '300750': 180, '002594': 260 }[symbol] || 100;
  let seed = symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const out = [];
  let price = base;
  const today = new Date('2025-11-14');
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    if (d.getDay() === 0 || d.getDay() === 6) continue; // 跳过周末
    price = Math.max(10, price * (1 + (rand() - 0.48) * 0.04));
    out.push({ date: d.toISOString().slice(0, 10), close: +price.toFixed(2) });
  }
  return out;
}
