require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');
const authRoutes = require('./routes/auth');
const discussionRoutes = require('./routes/discussion');
const strategyRoutes = require('./routes/strategy');
const marketRoutes = require('./routes/market');
const { errorHandler } = require('./middleware/errorHandler');
const logger = require('./middleware/logger');
const { fetchTickerData } = require('./services/marketService');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3001;
const WS_PUSH_INTERVAL_MS = 30_000;

// WebSocket — push ticker updates to connected clients every 30s

const wss = new WebSocketServer({ server, path: '/ws/market' });

const broadcastTicker = async () => {
  if (wss.clients.size === 0) return;

  try {
    const data = await fetchTickerData();
    const frame = JSON.stringify({ type: 'ticker', data });

    wss.clients.forEach((client) => {
      if (client.readyState === client.OPEN) {
        client.send(frame);
      }
    });
  } catch (err) {
    // non-fatal; clients fall back to REST polling
    console.error('WS broadcast error:', err.message);
  }
};

wss.on('connection', (ws) => {
  // send current data right away so the client doesn't have to wait 30s
  fetchTickerData()
    .then((data) => ws.send(JSON.stringify({ type: 'ticker', data })))
    .catch(() => {});

  ws.on('error', (err) => {
    console.error('WS client error:', err.message);
  });
});

setInterval(broadcastTicker, WS_PUSH_INTERVAL_MS);



app.use(cors());
app.use(express.json());
app.use(logger.logRequest);



app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.use('/api/auth', authRoutes);
app.use('/api/discussions', discussionRoutes);
app.use('/api/strategies', strategyRoutes);
app.use('/api/market', marketRoutes);

app.use(errorHandler);



server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws/market`);
});
