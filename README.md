# FundingList

Telegram 機器人，查詢各交易所永續合約資金費率。

## 支援交易所

- OKX
- Bybit
- Bitget
- BingX
- Gate.io
- MEXC
- LBANK

## 功能

### 資金費率列表

顯示各交易所的資金費率排行：
- 正費率 Top 5 - 費率最高的前五名
- 負費率 Top 5 - 費率最低的前五名

每筆資料包含交易對、費率、距離下次結算的倒數時間。

### 查詢交易對

輸入幣種名稱（如 BTC、ETH），查詢該幣種在各交易所的費率狀況：
- 顯示各交易所是否有該交易對
- 按費率排序（負費率到正費率）
- 計算跨交易所的最大費率差異

### 熱門交易對

查詢功能的快捷按鈕會自動顯示當前跨交易所費率差異最大的幣種，方便快速查看套利機會。

## 安裝

```bash
npm install
```

## 設定

複製 `.env.example` 為 `.env`，填入 Telegram Bot Token：

```
TELEGRAM_BOT_TOKEN=your_token_here
```

## 啟動

```bash
npm start
```

## 使用

- `/list` - 顯示功能選單
