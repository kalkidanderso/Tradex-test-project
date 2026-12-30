const { fetchTickerData, fetchChartData } = require('../services/marketService');

const getMarketTicker = async (req, res) => {
  try {
    const response = await fetchTickerData();
    res.json(response);
  } catch (error) {
    console.error('Get market ticker error:', error);
    res.status(502).json({ error: 'Failed to fetch market ticker' });
  }
};

const getMarketChart = async (req, res) => {
  try {
    const { symbol } = req.params;
    const response = await fetchChartData(symbol);
    res.json(response);
  } catch (error) {
    console.error('Get market chart error:', error);
    res.status(error.statusCode || 502).json({ error: error.message || 'Failed to fetch market chart' });
  }
};

module.exports = {
  getMarketTicker,
  getMarketChart,
};
