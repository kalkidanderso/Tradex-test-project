import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '@/lib/api';
import { Skeleton } from '@/components/ui/skeleton';

type Props = {
  symbol: string;
  name: string;
  isOpen: boolean;
};

type ChartPoint = {
  timestamp: string;
  price: number;
  time: string;
};

const ChartSkeleton = () => (
  <div className="space-y-2">
    <Skeleton className="h-4 w-28" />
    <Skeleton className="h-3 w-20" />
    <Skeleton className="mt-3 h-32 w-full" />
  </div>
);

const MarketChartPopover = ({ symbol, name, isOpen }: Props) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['market', 'chart', symbol],
    queryFn: () => api.getMarketChart(symbol),
    enabled: isOpen,
    staleTime: 5 * 60_000,
  });

  const { chartPoints, isPositive, lastPrice } = useMemo(() => {
    const points: ChartPoint[] = (data?.points ?? []).map((p) => ({
      ...p,
      time: new Date(p.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    }));

    const firstPrice = points[0]?.price ?? null;
    const last = points[points.length - 1]?.price ?? null;
    const up = firstPrice !== null && last !== null ? last >= firstPrice : true;

    return { chartPoints: points, isPositive: up, lastPrice: last };
  }, [data?.points]);

  const lineColor = isPositive ? '#22c55e' : '#ef4444';

  if (isLoading) return <ChartSkeleton />;

  if (isError || !chartPoints.length) {
    return <p className="text-xs text-muted-foreground">Chart unavailable.</p>;
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-semibold">{name}</p>
        <p className="text-xs text-muted-foreground">
          {lastPrice !== null &&
            `$${lastPrice.toLocaleString(undefined, { maximumFractionDigits: 4 })} · `}
          24h trend
        </p>
      </div>
      <div className="h-32 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartPoints}>
            <XAxis dataKey="time" hide />
            <YAxis domain={['dataMin', 'dataMax']} hide />
            <Tooltip
              formatter={(value: number) => [
                `$${value.toLocaleString(undefined, { maximumFractionDigits: 4 })}`,
                'Price',
              ]}
              labelFormatter={(label) => `Time: ${label}`}
              contentStyle={{
                backgroundColor: 'hsl(var(--card))',
                border: '1px solid hsl(var(--border))',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Line
              type="monotone"
              dataKey="price"
              stroke={lineColor}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default MarketChartPopover;
