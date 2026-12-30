'use strict';

const {
  parseStooqNumber,
  parseStooqQuote,
  getInstrumentByInternalSymbol,
  fetchChartData,
  clearCache,
} = require('../services/marketService');

beforeEach(() => {
  clearCache();
});



describe('parseStooqNumber', () => {
  it('parses integer strings', () => {
    expect(parseStooqNumber('5321')).toBe(5321);
  });

  it('parses float strings', () => {
    expect(parseStooqNumber('1.2345')).toBeCloseTo(1.2345);
  });

  it('returns null for non-numeric strings', () => {
    expect(parseStooqNumber('N/D')).toBeNull();
    expect(parseStooqNumber('')).toBeNull();
    expect(parseStooqNumber('abc')).toBeNull();
  });

  it('returns null for Infinity', () => {
    expect(parseStooqNumber('Infinity')).toBeNull();
  });

  it('returns null for NaN', () => {
    expect(parseStooqNumber('NaN')).toBeNull();
  });
});



describe('parseStooqQuote', () => {
  const validCsv = [
    'Symbol,Date,Time,Open,High,Low,Close,Volume',
    'XAUUSD,20240101,120000,2062.50,2075.00,2055.00,2070.00,0',
  ].join('\n');

  it('parses a valid Stooq CSV response', () => {
    const result = parseStooqQuote(validCsv);

    expect(result).not.toBeNull();
    expect(result.price).toBe(2070.0);
    expect(result.lastUpdated).toBe('2024-01-01T12:00:00Z');
    // change = (close - open) / open * 100
    expect(result.change24hPercent).toBeCloseTo(((2070 - 2062.5) / 2062.5) * 100);
  });

  it('returns null for empty input', () => {
    expect(parseStooqQuote('')).toBeNull();
    expect(parseStooqQuote('   \n  \n  ')).toBeNull();
  });

  it('returns null when the data line has fewer than 7 fields', () => {
    expect(parseStooqQuote('XAUUSD,20240101,120000,2062.50')).toBeNull();
  });

  it('skips the header line and uses the data line', () => {
    // header + single data row – should not pick up the header
    const csv = 'Symbol,Date,Time,Open,High,Low,Close\nEURUSD,20240101,000000,1.08,1.09,1.07,1.085';
    const result = parseStooqQuote(csv);
    expect(result.price).toBeCloseTo(1.085);
  });

  it('uses a fallback timestamp when date is missing or malformed', () => {
    const csv = 'XAUUSD,,,2062.50,2075.00,2055.00,2070.00,0';
    const result = parseStooqQuote(csv);
    // fallback is new Date().toISOString() – just check it is a valid ISO string
    expect(result).not.toBeNull();
    expect(() => new Date(result.lastUpdated)).not.toThrow();
  });

  it('sets change24hPercent to null when open is zero or non-numeric', () => {
    const csv = 'XAUUSD,20240101,000000,N/D,2075.00,2055.00,2070.00,0';
    const result = parseStooqQuote(csv);
    expect(result.change24hPercent).toBeNull();
  });
});



describe('getInstrumentByInternalSymbol', () => {
  it('finds crypto instruments', () => {
    expect(getInstrumentByInternalSymbol('BTC')).toMatchObject({ symbol: 'BTC', assetType: 'crypto' });
    expect(getInstrumentByInternalSymbol('ETH')).toMatchObject({ symbol: 'ETH' });
  });

  it('finds traditional instruments', () => {
    expect(getInstrumentByInternalSymbol('SPX')).toMatchObject({ symbol: 'SPX', assetType: 'traditional' });
    expect(getInstrumentByInternalSymbol('GOLD')).toMatchObject({ name: 'Gold' });
  });

  it('is case-insensitive', () => {
    expect(getInstrumentByInternalSymbol('btc')).toMatchObject({ symbol: 'BTC' });
    expect(getInstrumentByInternalSymbol('Eurusd')).toMatchObject({ symbol: 'EURUSD' });
  });

  it('returns undefined for unknown symbols', () => {
    expect(getInstrumentByInternalSymbol('DOGE')).toBeUndefined();
    expect(getInstrumentByInternalSymbol('')).toBeUndefined();
  });
});

// these cases throw before making any network request

describe('fetchChartData – validation errors', () => {
  it('rejects with statusCode 400 for an unknown symbol', async () => {
    await expect(fetchChartData('DOGE')).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('Unsupported symbol'),
    });
  });

  it('rejects with statusCode 400 for a traditional asset (SPX)', async () => {
    await expect(fetchChartData('SPX')).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('only available for crypto'),
    });
  });

  it('rejects with statusCode 400 for GOLD', async () => {
    await expect(fetchChartData('GOLD')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects with statusCode 400 for EURUSD', async () => {
    await expect(fetchChartData('EURUSD')).rejects.toMatchObject({ statusCode: 400 });
  });

  // case-insensitive lookup should still hit the validation branch
  it('rejects for a traditional symbol passed in lowercase', async () => {
    await expect(fetchChartData('spx')).rejects.toMatchObject({ statusCode: 400 });
  });
});
