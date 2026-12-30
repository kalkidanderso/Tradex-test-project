import { useEffect, useRef, useState } from 'react';
import type { MarketTickerResponse } from '@/lib/api';

const WS_URL = 'ws://localhost:3001/ws/market';
const RECONNECT_DELAY_MS = 5_000;

type MarketSocketState = {
  data: MarketTickerResponse | null;
  isConnected: boolean;
};

export const useMarketSocket = (): MarketSocketState => {
  const [data, setData] = useState<MarketTickerResponse | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;

    const connect = () => {
      if (!alive) return;

      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => setIsConnected(true);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string);
          if (msg.type === 'ticker') setData(msg.data);
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        if (alive) {
          reconnectRef.current = setTimeout(connect, RECONNECT_DELAY_MS);
        }
      };

      // let onclose handle the reconnect
      ws.onerror = () => ws.close();
    };

    connect();

    return () => {
      alive = false;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      wsRef.current?.close();
    };
  }, []);

  return { data, isConnected };
};
