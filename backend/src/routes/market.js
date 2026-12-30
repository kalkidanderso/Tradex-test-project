const { Router } = require('express');
const { getMarketTicker, getMarketChart } = require('../controllers/marketController');

const router = Router();

router.get('/ticker', getMarketTicker);
router.get('/chart/:symbol', getMarketChart);

module.exports = router;
