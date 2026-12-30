import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useMarketSocket } from '@/hooks/useMarketSocket';
import { Skeleton } from '@/components/ui/skeleton';
import MarketTickerItem from './MarketTickerItem';

const TickerSkeleton = () => (
  <div className="mb-6 rounded-lg border bg-card/70">
    <div className="flex items-center justify-between border-b px-4 py-2">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-3 w-16" />
    </div>
    <div className="flex gap-0 px-1 py-1">
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex min-w-[180px] flex-col gap-1.5 border-r px-4 py-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-12" />
        </div>
      ))}
    </div>
  </div>
);

const MarketTickerBar = () => {
  const { data: wsData, isConnected } = useMarketSocket();

  // REST polling runs as the primary source until the WebSocket delivers its
  // first frame. After that, React Query stays mounted but its data is unused.
  const { data: restData, isLoading, isError } = useQuery({
    queryKey: ['market', 'ticker'],
    queryFn: () => api.getMarketTicker(),
    refetchInterval: 30_000,
    staleTime: 25_000,
    refetchOnWindowFocus: false,
  });

  // websocket data takes precedence once it arrives
  const data = wsData ?? restData;
  const instruments = data?.instruments ?? [];
  // duplicate the list so the CSS scroll animation loops seamlessly
  const scrollItems = instruments.length ? [...instruments, ...instruments] : [];

  if (isLoading && !wsData) {
    return <TickerSkeleton />;
  }

  if (isError && !wsData) {
    return (
      <div className="mb-6 rounded-lg border bg-card/70 px-4 py-3">
        <p className="text-sm text-muted-foreground">Live market data is currently unavailable.</p>
      </div>
    );
  }

  return (
    <div className="mb-6 overflow-hidden rounded-lg border bg-card/70">
      <div className="flex items-center justify-between border-b px-4 py-2">
        <p className="text-xs font-medium text-muted-foreground">Live Markets</p>
        <div className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full transition-colors ${
              isConnected ? 'bg-green-500' : 'bg-yellow-500'
            }`}
          />
          <span className="text-xs text-muted-foreground">
            {isConnected ? 'Live' : 'Polling · 30s'}
          </span>
        </div>
      </div>
      <div className="overflow-hidden">
        <div className="market-ticker-track">
          {scrollItems.map((instrument, index) => (
            <MarketTickerItem key={`${instrument.symbol}-${index}`} instrument={instrument} />
          ))}
        </div>
      </div>
    </div>
  );
};

export default MarketTickerBar;
