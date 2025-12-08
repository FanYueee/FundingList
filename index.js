require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { fetchAllExchanges, formatMessage, formatSymbolQuery, getHotSymbols } = require('./exchanges');

// 檢查環境變數
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

if (!BOT_TOKEN) {
  console.error('錯誤: 請在 .env 文件中設定 TELEGRAM_BOT_TOKEN');
  console.log('範例: TELEGRAM_BOT_TOKEN=your_bot_token_here');
  process.exit(1);
}

// 創建 Telegram Bot
const bot = new TelegramBot(BOT_TOKEN, { polling: true });

// 儲存用戶狀態（等待輸入交易對）
const userStates = {};

// Cache 資料
let cachedData = null;
let cacheTime = 0;
const CACHE_TTL = 10000; // 10 秒 Cache

console.log('Telegram 機器人已啟動');

// Cache 資料（帶緩存）
async function getData() {
  const now = Date.now();
  if (cachedData && (now - cacheTime) < CACHE_TTL) {
    return cachedData;
  }
  cachedData = await fetchAllExchanges();
  cacheTime = now;
  return cachedData;
}

// /start 指令
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const welcomeMessage = `
👋 歡迎使用資金費率機器人！

📊 本機器人可以查詢以下交易所的資金費率:
• OKX
• Bybit
• Bitget
• BingX
• Gate.io
• MEXC
• LBANK

使用 /list 指令開始查詢
  `;
  bot.sendMessage(chatId, welcomeMessage);
});

// /list 指令 - 顯示按鈕面板
bot.onText(/\/list/, (msg) => {
  const chatId = msg.chat.id;

  const keyboard = {
    inline_keyboard: [
      [{ text: '📊 資金費率列表', callback_data: 'funding_rate_list' }],
      [{ text: '🔍 查詢交易對', callback_data: 'search_symbol' }]
    ]
  };

  bot.sendMessage(chatId, '請選擇要查看的功能:', {
    reply_markup: keyboard
  });
});

// 常用按鈕鍵盤
function getCommonKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '📊 費率列表', callback_data: 'funding_rate_list' },
        { text: '🔍 查詢交易對', callback_data: 'search_symbol' }
      ]
    ]
  };
}

// 處理按鈕回調
bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const messageId = query.message.message_id;

  if (query.data === 'funding_rate_list' || query.data === 'refresh_list') {
    bot.answerCallbackQuery(query.id, { text: '正在獲取資料...' });

    const loadingMsg = await bot.sendMessage(chatId, '⏳ 正在從各交易所獲取資金費率資料，請稍候...');

    try {
      const data = await getData();
      const message = formatMessage(data);

      bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});

      bot.sendMessage(chatId, message, {
        parse_mode: 'HTML',
        reply_markup: getCommonKeyboard()
      });

    } catch (error) {
      console.error('Error fetching data:', error);
      bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});
      bot.sendMessage(chatId, '❌ 獲取資料時發生錯誤，請稍後再試。');
    }
  }

  if (query.data === 'search_symbol') {
    bot.answerCallbackQuery(query.id);
    userStates[chatId] = { waitingForSymbol: true };

    // 獲取熱門交易對作為快捷按鈕
    const data = await getData();
    const hotSymbols = getHotSymbols(data, 6);

    // 分成兩行，每行3個
    const row1 = hotSymbols.slice(0, 3).map(s => ({ text: s, callback_data: `query_${s}` }));
    const row2 = hotSymbols.slice(3, 6).map(s => ({ text: s, callback_data: `query_${s}` }));

    const keyboard = {
      inline_keyboard: [
        row1,
        row2,
        [{ text: '❌ 取消', callback_data: 'cancel_search' }]
      ]
    };

    bot.sendMessage(chatId, '🔍 請輸入要查詢的交易對（例如: BTC、ETH、SOL）\n或點擊下方熱門交易對:', {
      reply_markup: keyboard
    });
  }

  if (query.data === 'cancel_search') {
    bot.answerCallbackQuery(query.id);
    delete userStates[chatId];
    bot.sendMessage(chatId, '已取消查詢。', {
      reply_markup: getCommonKeyboard()
    });
  }

  // 處理快捷查詢按鈕
  if (query.data.startsWith('query_')) {
    const symbol = query.data.replace('query_', '');
    bot.answerCallbackQuery(query.id, { text: `查詢 ${symbol}...` });
    delete userStates[chatId];
    await handleSymbolQuery(chatId, symbol);
  }
});

// 處理交易對查詢
async function handleSymbolQuery(chatId, symbol) {
  const loadingMsg = await bot.sendMessage(chatId, `⏳ 正在查詢 ${symbol.toUpperCase()} 在各交易所的資金費率...`);

  try {
    const data = await getData();
    const message = formatSymbolQuery(data, symbol);

    bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});

    // 動態生成熱門交易對按鈕
    const hotSymbols = getHotSymbols(data, 3);
    const hotButtons = hotSymbols.map(s => ({ text: s, callback_data: `query_${s}` }));

    const keyboard = {
      inline_keyboard: [
        hotButtons,
        [
          { text: '📊 費率列表', callback_data: 'funding_rate_list' },
          { text: '🔍 其他查詢', callback_data: 'search_symbol' }
        ]
      ]
    };

    bot.sendMessage(chatId, message, {
      parse_mode: 'HTML',
      reply_markup: keyboard
    });

  } catch (error) {
    console.error('Error querying symbol:', error);
    bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});
    bot.sendMessage(chatId, '❌ 查詢時發生錯誤，請稍後再試。');
  }
}

// 處理用戶輸入的交易對
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;

  // 忽略指令
  if (!text || text.startsWith('/')) return;

  // 檢查是否在等待輸入交易對
  if (userStates[chatId]?.waitingForSymbol) {
    delete userStates[chatId];
    await handleSymbolQuery(chatId, text.trim().toUpperCase());
  }
});

// 錯誤處理
bot.on('polling_error', (error) => {
  console.error('Polling error:', error.message);
});

// 關閉
process.on('SIGINT', () => {
  console.log('\n正在關閉機器人');
  bot.stopPolling();
  process.exit(0);
});
