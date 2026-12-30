const https = require('https');

const PROVIDER_NAME = 'binance+stooq';
const REQUEST_TIMEOUT_MS = 7000;
const RETRY_COUNT = 1;

// just under the 30s refetch interval so stale data never slips through at the boundary
const TICKER_CACHE_TTL = 25_000;
const CHART_CACHE_TTL = 5 * 60_000;

const CRYPTO_INSTRUMENTS = [
  { symbol: 'BTC', name: 'Bitcoin', binanceSymbol: 'BTCUSDT', assetType: 'crypto' },
  { symbol: 'ETH', name: 'Ethereum', binanceSymbol: 'ETHUSDT', assetType: 'crypto' },
  { symbol: 'SOL', name: 'Solana', binanceSymbol: 'SOLUSDT', assetType: 'crypto' },
  { symbol: 'BNB', name: 'BNB', binanceSymbol: 'BNBUSDT', assetType: 'crypto' },
  { symbol: 'XRP', name: 'XRP', binanceSymbol: 'XRPUSDT', assetType: 'crypto' },
];

const TRADITIONAL_INSTRUMENTS = [
  { symbol: 'SPX', name: 'S&P 500', stooqSymbol: '^spx', assetType: 'traditional' },
  { symbol: 'GOLD', name: 'Gold', stooqSymbol: 'xauusd', assetType: 'traditional' },
  { symbol: 'EURUSD', name: 'EUR/USD', stooqSymbol: 'eurusd', assetType: 'traditional' },
];

const INSTRUMENTS = [...CRYPTO_INSTRUMENTS, ...TRADITIONAL_INSTRUMENTS];

// in-process cache — avoids hammering external APIs on every poll

const cache = new Map();

const getCached = (key) => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > entry.ttl) {
    cache.delete(key);
    return null;
  }
  return entry.data;
};

const setCached = (key, data, ttl) => {
  cache.set(key, { data, at: Date.now(), ttl });
};

const clearCache = () => cache.clear();

// generic HTTP helpers

const fetchText = (url) =>
  new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'tradex-market-proxy/1.0',
          Accept: 'application/json,text/csv,*/*',
        },
      },
      (res) => {
        let rawData = '';

        res.on('data', (chunk) => {
          rawData += chunk;
        });

        res.on('end', () => {
          if (res.statusCode >= 400) {
            reject(new Error(`Provider request failed with status ${res.statusCode}`));
            return;
          }
          resolve(rawData);
        });
      }
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error('Provider request timed out'));
    });

    req.on('error', reject);
  });

const fetchTextWithRetry = async (url) => {
  let lastError = null;

  for (let attempt = 0; attempt <= RETRY_COUNT; attempt += 1) {
    try {
      return await fetchText(url);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError;
};

const fetchJsonWithRetry = async (url) => {
  const raw = await fetchTextWithRetry(url);

  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Provider returned invalid JSON');
  }
};



const getInstrumentByInternalSymbol = (symbol) =>
  INSTRUMENTS.find((i) => i.symbol.toLowerCase() === symbol.toLowerCase());

// Stooq returns a simple CSV — parse it into a usable quote

const parseStooqNumber = (value) => {
  if (!value || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseStooqTimestamp = (date, time) => {
  if (!date || date.length !== 8) {
    return new Date().toISOString();
  }

  const year = date.slice(0, 4);
  const month = date.slice(4, 6);
  const day = date.slice(6, 8);
  const formattedTime =
    time && time.length === 6
      ? `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}`
      : '00:00:00';

  return `${year}-${month}-${day}T${formattedTime}Z`;
};

const parseStooqQuote = (rawCsv) => {
  const lines = rawCsv
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) return null;

  const dataLine =
    lines.find((line) => !line.startsWith('Symbol') && !line.startsWith('SYMBOL')) || lines[0];

  const parts = dataLine.split(',');

  if (parts.length < 7) return null;

  const open = parseStooqNumber(parts[3]);
  const close = parseStooqNumber(parts[6]);
  const change24hPercent = open && close ? ((close - open) / open) * 100 : null;

  return {
    price: close,
    change24hPercent,
    lastUpdated: parseStooqTimestamp(parts[1], parts[2]),
  };
};



// Binance requires the symbols array JSON-encoded and URL-encoded as a query param
const buildBinanceBatchTickerUrl = () => {
  const symbols = JSON.stringify(CRYPTO_INSTRUMENTS.map((i) => i.binanceSymbol));
  return `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbols)}`;
};

// 24 hourly candles — enough for a clean 24h chart
const buildBinanceKlinesUrl = (binanceSymbol) =>
  `https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=1h&limit=24`;

const buildStooqUrl = (stooqSymbol) =>
  `https://stooq.com/q/l/?s=${encodeURIComponent(stooqSymbol)}&i=d`;



const fetchTickerData = async () => {
  const cached = getCached('ticker');
  if (cached) return cached;

  const requestedAt = new Date().toISOString();
  const statuses = {};
  const instruments = [];

  // single batch request covers all five crypto symbols
  try {
    const payload = await fetchJsonWithRetry(buildBinanceBatchTickerUrl());
    const byBinanceSymbol = new Map(payload.map((item) => [item.symbol, item]));

    CRYPTO_INSTRUMENTS.forEach((instrument) => {
      const quote = byBinanceSymbol.get(instrument.binanceSymbol);
      const price = parseStooqNumber(quote?.lastPrice);
      const changePercent = parseStooqNumber(quote?.priceChangePercent);

      if (!quote || !Number.isFinite(price)) {
        statuses[instrument.symbol] = { ok: false, error: 'Price unavailable from Binance' };
        instruments.push({
          symbol: instrument.symbol,
          name: instrument.name,
          assetType: instrument.assetType,
          price: null,
          change24hPercent: null,
          lastUpdated: requestedAt,
          available: false,
        });
        return;
      }

      statuses[instrument.symbol] = { ok: true };
      instruments.push({
        symbol: instrument.symbol,
        name: instrument.name,
        assetType: instrument.assetType,
        price,
        change24hPercent: changePercent,
        lastUpdated: requestedAt,
        available: true,
      });
    });
  } catch {
    CRYPTO_INSTRUMENTS.forEach((instrument) => {
      statuses[instrument.symbol] = { ok: false, error: 'Crypto provider unavailable' };
      instruments.push({
        symbol: instrument.symbol,
        name: instrument.name,
        assetType: instrument.assetType,
        price: null,
        change24hPercent: null,
        lastUpdated: requestedAt,
        available: false,
      });
    });
  }

  await Promise.all(
    TRADITIONAL_INSTRUMENTS.map(async (instrument) => {
      try {
        const rawQuote = await fetchTextWithRetry(buildStooqUrl(instrument.stooqSymbol));
        const parsed = parseStooqQuote(rawQuote);

        if (!parsed || !Number.isFinite(parsed.price)) {
          statuses[instrument.symbol] = { ok: false, error: 'Traditional quote unavailable' };
          instruments.push({
            symbol: instrument.symbol,
            name: instrument.name,
            assetType: instrument.assetType,
            price: null,
            change24hPercent: null,
            lastUpdated: requestedAt,
            available: false,
          });
          return;
        }

        statuses[instrument.symbol] = { ok: true };
        instruments.push({
          symbol: instrument.symbol,
          name: instrument.name,
          assetType: instrument.assetType,
          price: parsed.price,
          change24hPercent: parsed.change24hPercent,
          lastUpdated: parsed.lastUpdated,
          available: true,
        });
      } catch {
        statuses[instrument.symbol] = { ok: false, error: 'Traditional provider unavailable' };
        instruments.push({
          symbol: instrument.symbol,
          name: instrument.name,
          assetType: instrument.assetType,
          price: null,
          change24hPercent: null,
          lastUpdated: requestedAt,
          available: false,
        });
      }
    })
  );

  const result = {
    instruments: INSTRUMENTS.map((i) => instruments.find((item) => item.symbol === i.symbol)),
    meta: {
      provider: PROVIDER_NAME,
      requestedAt,
      partialFailure: Object.values(statuses).some((s) => !s.ok),
      statuses,
    },
  };

  setCached('ticker', result, TICKER_CACHE_TTL);
  return result;
};

const fetchChartData = async (symbol) => {
  const instrument = getInstrumentByInternalSymbol(symbol);

  if (!instrument) {
    const err = new Error(`Unsupported symbol: ${symbol}`);
    err.statusCode = 400;
    throw err;
  }

  if (instrument.assetType !== 'crypto') {
    const err = new Error(`Chart is only available for crypto symbols. Received: ${symbol}`);
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = `chart:${symbol.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // Binance klines: [openTime, open, high, low, close, vol, closeTime, ...]
  const payload = await fetchJsonWithRetry(buildBinanceKlinesUrl(instrument.binanceSymbol));

  const points = payload
    .map((candle) => {
      const closeTime = candle?.[6];
      const closePrice = parseStooqNumber(candle?.[4]);

      if (!Number.isFinite(closeTime) || !Number.isFinite(closePrice)) return null;

      return { timestamp: new Date(closeTime).toISOString(), price: closePrice };
    })
    .filter(Boolean);

  if (!points.length) {
    const err = new Error(`No chart data available for ${symbol}`);
    err.statusCode = 502;
    throw err;
  }

  const result = {
    symbol: instrument.symbol,
    name: instrument.name,
    assetType: instrument.assetType,
    points,
    meta: {
      provider: PROVIDER_NAME,
      requestedAt: new Date().toISOString(),
      pointCount: points.length,
    },
  };

  setCached(cacheKey, result, CHART_CACHE_TTL);
  return result;
};

module.exports = {
  fetchTickerData,
  fetchChartData,
  // exported for unit testing only
  clearCache,
  parseStooqNumber,
  parseStooqQuote,
  getInstrumentByInternalSymbol,
};
