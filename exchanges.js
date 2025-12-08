const axios = require('axios');

// 計算距離下次結算的倒數時間 (格式: HH:MM)
function formatCountdown(nextFundingTime) {
  if (!nextFundingTime) return '--:--';

  const now = Date.now();
  const diff = nextFundingTime - now;

  if (diff <= 0) return '00:00';

  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

// 格式化費率為百分比
function formatRate(rate) {
  if (rate === null || rate === undefined) return 'N/A';
  return (parseFloat(rate) * 100).toFixed(4) + '%';
}

// OKX - 使用 ANY 參數一次獲取全部
async function fetchOKX() {
  try {
    const response = await axios.get('https://www.okx.com/api/v5/public/funding-rate', {
      params: { instId: 'ANY' },
      timeout: 10000
    });

    if (response.data.code !== '0') return [];

    return response.data.data
      .filter(item => item.instId.includes('-USDT-SWAP'))
      .map(item => ({
        symbol: item.instId.replace('-USDT-SWAP', ''),
        rate: parseFloat(item.fundingRate),
        nextFundingTime: parseInt(item.nextFundingTime),
        countdown: formatCountdown(parseInt(item.nextFundingTime))
      }));
  } catch (error) {
    console.error('OKX API Error:', error.message);
    return [];
  }
}

// Bybit
async function fetchBybit() {
  try {
    const response = await axios.get('https://api.bybit.com/v5/market/tickers', {
      params: { category: 'linear' },
      timeout: 10000
    });

    if (response.data.retCode !== 0) return [];

    return response.data.result.list
      .filter(item => item.fundingRate)
      .map(item => ({
        symbol: item.symbol,
        rate: parseFloat(item.fundingRate),
        nextFundingTime: parseInt(item.nextFundingTime),
        countdown: formatCountdown(parseInt(item.nextFundingTime))
      }));
  } catch (error) {
    console.error('Bybit API Error:', error.message);
    return [];
  }
}

// Bitget
async function fetchBitget() {
  try {
    const response = await axios.get('https://api.bitget.com/api/v2/mix/market/tickers', {
      params: { productType: 'USDT-FUTURES' },
      timeout: 10000
    });

    if (response.data.code !== '00000') return [];

    // 獲取下次結算時間 (Bitget 每8小時結算一次: 00:00, 08:00, 16:00 UTC)
    const now = new Date();
    const utcHours = now.getUTCHours();
    let nextSettlement;
    if (utcHours < 8) {
      nextSettlement = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 0, 0));
    } else if (utcHours < 16) {
      nextSettlement = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 16, 0, 0));
    } else {
      nextSettlement = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
    }

    return response.data.data
      .filter(item => item.fundingRate)
      .map(item => ({
        symbol: item.symbol.replace('USDT', '/USDT'),
        rate: parseFloat(item.fundingRate),
        nextFundingTime: nextSettlement.getTime(),
        countdown: formatCountdown(nextSettlement.getTime())
      }));
  } catch (error) {
    console.error('Bitget API Error:', error.message);
    return [];
  }
}

// BingX
async function fetchBingX() {
  try {
    const response = await axios.get('https://open-api.bingx.com/openApi/swap/v2/quote/premiumIndex', {
      timeout: 10000
    });

    if (response.data.code !== 0) return [];

    return response.data.data.map(item => ({
      symbol: item.symbol,
      rate: parseFloat(item.lastFundingRate),
      nextFundingTime: parseInt(item.nextFundingTime),
      countdown: formatCountdown(parseInt(item.nextFundingTime))
    }));
  } catch (error) {
    console.error('BingX API Error:', error.message);
    return [];
  }
}

// Gate.io - 合併 contracts 和 tickers 數據
async function fetchGate() {
  try {
    // 並行請求兩個 API
    const [contractsRes, tickersRes] = await Promise.all([
      axios.get('https://api.gateio.ws/api/v4/futures/usdt/contracts', { timeout: 10000 }),
      axios.get('https://api.gateio.ws/api/v4/futures/usdt/tickers', { timeout: 10000 })
    ]);

    // 建立合約名稱到下次結算時間的映射
    const nextFundingMap = {};
    for (const contract of contractsRes.data) {
      if (contract.funding_next_apply) {
        nextFundingMap[contract.name] = parseInt(contract.funding_next_apply) * 1000;
      }
    }

    return tickersRes.data
      .filter(item => item.funding_rate)
      .map(item => {
        const nextTime = nextFundingMap[item.contract] || null;
        return {
          symbol: item.contract,
          rate: parseFloat(item.funding_rate),
          nextFundingTime: nextTime,
          countdown: formatCountdown(nextTime)
        };
      });
  } catch (error) {
    console.error('Gate API Error:', error.message);
    return [];
  }
}

// MEXC - 一次獲取全部
async function fetchMEXC() {
  try {
    const response = await axios.get('https://contract.mexc.com/api/v1/contract/funding_rate', {
      timeout: 10000
    });

    if (!response.data.success || !response.data.data) return [];

    return response.data.data
      .filter(item => item.symbol.endsWith('_USDT'))
      .map(item => ({
        symbol: item.symbol,
        rate: parseFloat(item.fundingRate),
        nextFundingTime: parseInt(item.nextSettleTime),
        countdown: formatCountdown(parseInt(item.nextSettleTime))
      }));
  } catch (error) {
    console.error('MEXC API Error:', error.message);
    return [];
  }
}

// LBANK - 一次獲取全部
async function fetchLBank() {
  try {
    const response = await axios.get('https://lbkperp.lbank.com/cfd/openApi/v1/pub/marketData', {
      params: { productGroup: 'SwapU' },
      timeout: 10000
    });

    if (!response.data.data) return [];

    return response.data.data
      .filter(item => item.fundingRate && item.symbol.endsWith('USDT'))
      .map(item => ({
        symbol: item.symbol,
        rate: parseFloat(item.fundingRate),
        nextFundingTime: parseInt(item.nextFeeTime),
        countdown: formatCountdown(parseInt(item.nextFeeTime))
      }));
  } catch (error) {
    console.error('LBANK API Error:', error.message);
    return [];
  }
}

// Bitunix - 先取得交易對列表，再並行查詢費率
async function fetchBitunix() {
  try {
    // 1. 獲取所有交易對
    const tickersRes = await axios.get('https://fapi.bitunix.com/api/v1/futures/market/tickers', {
      timeout: 10000
    });

    if (tickersRes.data.code !== 0 || !tickersRes.data.data) return [];

    // 取前 50 個交易對
    const symbols = tickersRes.data.data.slice(0, 50).map(item => item.symbol);

    // 2. 並行查詢每個交易對的資金費率
    const promises = symbols.map(symbol =>
      axios.get('https://fapi.bitunix.com/api/v1/futures/market/funding_rate', {
        params: { symbol },
        timeout: 8000
      }).catch(() => null)
    );

    const results = await Promise.all(promises);
    const data = [];

    // 計算下次結算時間 (每8小時: 00:00, 08:00, 16:00 UTC)
    const now = new Date();
    const utcHours = now.getUTCHours();
    let nextSettlement;
    if (utcHours < 8) {
      nextSettlement = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 0, 0));
    } else if (utcHours < 16) {
      nextSettlement = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 16, 0, 0));
    } else {
      nextSettlement = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
    }

    for (const res of results) {
      if (res && res.data.code === 0 && res.data.data) {
        const item = res.data.data;
        if (item.fundingRate) {
          data.push({
            symbol: item.symbol,
            rate: parseFloat(item.fundingRate),
            nextFundingTime: nextSettlement.getTime(),
            countdown: formatCountdown(nextSettlement.getTime())
          });
        }
      }
    }

    return data;
  } catch (error) {
    console.error('Bitunix API Error:', error.message);
    return [];
  }
}

// 獲取排名前5的資金費率 (絕對值最高)
function getTop5(data, ascending = false) {
  return data
    .filter(item => item.rate !== null && !isNaN(item.rate))
    .sort((a, b) => ascending ? a.rate - b.rate : b.rate - a.rate)
    .slice(0, 5);
}

// 獲取所有交易所的資金費率
async function fetchAllExchanges() {
  const results = await Promise.allSettled([
    fetchOKX(),
    fetchBybit(),
    fetchBitget(),
    fetchBingX(),
    fetchGate(),
    fetchMEXC(),
    fetchLBank()
  ]);

  const exchanges = ['OKX', 'BYBIT', 'BITGET', 'BINGX', 'GATE', 'MEXC', 'LBANK'];
  const data = {};

  results.forEach((result, index) => {
    const exchange = exchanges[index];
    if (result.status === 'fulfilled' && result.value.length > 0) {
      data[exchange] = {
        top5Positive: getTop5(result.value, false),
        top5Negative: getTop5(result.value, true),
        all: result.value
      };
    } else {
      data[exchange] = {
        top5Positive: [],
        top5Negative: [],
        all: [],
        error: result.reason?.message || '無數據'
      };
    }
  });

  return data;
}

// 格式化交易對名稱（確保有 /USDT）
function formatSymbol(symbol) {
  let clean = symbol
    .replace(/-USDT$/, '')
    .replace(/_USDT$/, '')
    .replace(/USDT$/, '')
    .replace(/\/USDT$/, '');
  return `${clean}/USDT`;
}

// 格式化交易對名稱（只取基礎幣種）
function getBaseSymbol(symbol) {
  return symbol
    .replace(/-USDT.*$/, '')
    .replace(/_USDT.*$/, '')
    .replace(/USDT$/, '')
    .replace(/\/USDT$/, '')
    .replace(/-SWAP$/, '')
    .toUpperCase();
}

// 對齊格式化輸出（固定寬度，全部靠左）
function formatAligned(symbol, rate, countdown) {
  const sym = formatSymbol(symbol).padEnd(12);
  const rateStr = formatRate(rate).padEnd(9);
  return `${sym}│${rateStr}│${countdown}`;
}

// 格式化輸出訊息
function formatMessage(data) {
  let message = '📊 <b>資金費率排行榜</b>\n';
  message += '━━━━━━━━━━━━━━━━━━\n\n';

  const exchanges = ['OKX', 'BYBIT', 'BITGET', 'BINGX', 'GATE', 'MEXC', 'LBANK'];

  for (const exchange of exchanges) {
    const exchangeData = data[exchange];
    message += `<b>【${exchange}】</b>\n`;

    if (!exchangeData || exchangeData.error || exchangeData.top5Positive.length === 0) {
      message += '⚠️ 暫無數據\n\n';
      continue;
    }

    message += '📈 正費率 Top 5:\n';
    exchangeData.top5Positive.forEach((item) => {
      message += `<code>${formatAligned(item.symbol, item.rate, item.countdown)}</code>\n`;
    });

    message += '\n📉 負費率 Top 5:\n';
    exchangeData.top5Negative.forEach((item) => {
      message += `<code>${formatAligned(item.symbol, item.rate, item.countdown)}</code>\n`;
    });

    message += '\n';
  }

  message += `\n🕐 更新時間: ${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;

  return message;
}

// 查詢特定交易對在各交易所的情況
function formatSymbolQuery(data, querySymbol) {
  const baseSymbol = getBaseSymbol(querySymbol);
  let message = `🔍 <b>查詢: ${baseSymbol}/USDT</b>\n`;
  message += '━━━━━━━━━━━━━━━━━━\n\n';

  const exchanges = ['OKX', 'BYBIT', 'BITGET', 'BINGX', 'GATE', 'MEXC', 'LBANK'];
  const results = [];

  for (const exchange of exchanges) {
    const exchangeData = data[exchange];
    if (!exchangeData || !exchangeData.all) continue;

    const found = exchangeData.all.find(item =>
      getBaseSymbol(item.symbol) === baseSymbol
    );

    if (found) {
      results.push({
        exchange,
        exists: true,
        rate: found.rate,
        countdown: found.countdown
      });
    } else {
      results.push({
        exchange,
        exists: false,
        rate: null,
        countdown: null
      });
    }
  }

  // 按費率排序（負費率最高到正費率）
  results.sort((a, b) => {
    if (!a.exists) return 1;
    if (!b.exists) return -1;
    return a.rate - b.rate;
  });

  // 計算最大差異
  const existingRates = results.filter(r => r.exists).map(r => r.rate);
  let maxSpread = 0;
  if (existingRates.length >= 2) {
    const maxRate = Math.max(...existingRates);
    const minRate = Math.min(...existingRates);
    maxSpread = maxRate - minRate;
  }

  for (const r of results) {
    const status = r.exists ? ' ✅ ' : ' ❌ ';
    const rateStr = r.exists ? formatRate(r.rate).padEnd(9) : '---------';
    const timeStr = r.exists ? r.countdown : '-----';
    const exName = r.exchange.padEnd(6);
    message += `<code>${exName}│${status}│${rateStr}│${timeStr}</code>\n`;
  }

  // 顯示最大差異
  if (maxSpread > 0) {
    message += `\n📊 最大費率差異: <b>${(maxSpread * 100).toFixed(4)}%</b>`;
  }

  message += `\n🕐 更新時間: ${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;

  return message;
}

// 獲取熱門交易對（根據跨交易所費率差距最大）
function getHotSymbols(data, count = 6) {
  const exchanges = ['OKX', 'BYBIT', 'BITGET', 'BINGX', 'GATE', 'MEXC', 'LBANK'];
  const symbolRates = {};

  // 收集所有 top5 中出現的交易對
  const topSymbols = new Set();
  for (const exchange of exchanges) {
    const exchangeData = data[exchange];
    if (!exchangeData) continue;
    const allTop = [...(exchangeData.top5Positive || []), ...(exchangeData.top5Negative || [])];
    for (const item of allTop) {
      topSymbols.add(getBaseSymbol(item.symbol));
    }
  }

  // 對這些交易對，從所有交易所收集完整費率數據
  for (const baseSymbol of topSymbols) {
    symbolRates[baseSymbol] = [];

    for (const exchange of exchanges) {
      const exchangeData = data[exchange];
      if (!exchangeData || !exchangeData.all) continue;

      const found = exchangeData.all.find(item =>
        getBaseSymbol(item.symbol) === baseSymbol
      );

      if (found) {
        symbolRates[baseSymbol].push(found.rate);
      }
    }
  }

  // 計算每個交易對的跨交易所費率差距
  const scored = Object.entries(symbolRates).map(([symbol, rates]) => {
    if (rates.length < 2) {
      return { symbol, spread: 0 };
    }
    const maxRate = Math.max(...rates);
    const minRate = Math.min(...rates);
    const spread = maxRate - minRate;
    return { symbol, spread };
  });

  // 按差距排序，取前 count 個
  scored.sort((a, b) => b.spread - a.spread);

  return scored.slice(0, count).map(item => item.symbol);
}

// 控制台輸出格式
function formatConsoleOutput(data) {
  console.log('\n' + '='.repeat(60));
  console.log('📊 資金費率排行榜');
  console.log('='.repeat(60) + '\n');

  const exchanges = ['OKX', 'BYBIT', 'BITGET', 'BINGX', 'GATE', 'MEXC', 'LBANK'];

  for (const exchange of exchanges) {
    const exchangeData = data[exchange];
    console.log(`\n【${exchange}】`);
    console.log('-'.repeat(40));

    if (exchangeData.error || exchangeData.top5Positive.length === 0) {
      console.log('⚠️ 暫無數據');
      continue;
    }

    console.log('\n🔺 正費率 Top 5:');
    console.log('商品\t\t\t費率\t\t倒數時間');
    exchangeData.top5Positive.forEach((item, idx) => {
      const symbol = item.symbol.padEnd(16);
      const rate = formatRate(item.rate).padEnd(12);
      console.log(`${idx + 1}. ${symbol}${rate}${item.countdown}`);
    });

    console.log('\n🔻 負費率 Top 5:');
    console.log('商品\t\t\t費率\t\t倒數時間');
    exchangeData.top5Negative.forEach((item, idx) => {
      const symbol = item.symbol.padEnd(16);
      const rate = formatRate(item.rate).padEnd(12);
      console.log(`${idx + 1}. ${symbol}${rate}${item.countdown}`);
    });
  }

  console.log('\n' + '='.repeat(60));
  console.log(`🕐 更新時間: ${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`);
  console.log('='.repeat(60) + '\n');
}

module.exports = {
  fetchAllExchanges,
  formatMessage,
  formatSymbolQuery,
  getHotSymbols,
  formatConsoleOutput,
  formatRate,
  formatCountdown
};
