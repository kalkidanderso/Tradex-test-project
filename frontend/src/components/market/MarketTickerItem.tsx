import { createPortal } from 'react-dom';
import { useRef, useState, useEffect, useMemo } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { MarketTickerInstrument } from '@/lib/api';
import MarketChartPopover from './MarketChartPopover';

type Props = {
  instrument: MarketTickerInstrument;
};

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

const percentFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatPrice = (price: number | null): string => {
  if (price === null) return 'N/A';
  if (price > 0 && price < 1) return `$${price.toFixed(4)}`;
  return currencyFormatter.format(price);
};

const formatChange = (change: number | null): string => {
  if (change === null) return 'N/A';
  const sign = change > 0 ? '+' : '';
  return `${sign}${percentFormatter.format(change)}%`;
};

const MarketTickerItem = ({ instrument }: Props) => {
  const [showChart, setShowChart] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const canShowChart = instrument.assetType === 'crypto';

  const isPositive = useMemo(
    () => (instrument.change24hPercent ?? 0) >= 0,
    [instrument.change24hPercent]
  );

  // clean up on unmount
  useEffect(() => () => { if (hideTimer.current) clearTimeout(hideTimer.current); }, []);

  const open = () => {
    if (!canShowChart) return;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPos({ top: rect.bottom + 8, left: rect.left });
    }
    setShowChart(true);
  };

  const scheduleClose = () => {
    hideTimer.current = setTimeout(() => setShowChart(false), 150);
  };

  const cancelClose = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={open}
        onMouseLeave={scheduleClose}
        className="flex min-w-[180px] items-center justify-between gap-3 border-r px-4 py-3 text-left transition-colors hover:bg-accent/50"
      >
        <div>
          <p className="text-xs text-muted-foreground">{instrument.name}</p>
          <p className="text-sm font-semibold">{instrument.symbol}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold">{formatPrice(instrument.price)}</p>
          <p
            className={`inline-flex items-center justify-end gap-1 text-xs ${
              instrument.available
                ? isPositive
                  ? 'text-green-500'
                  : 'text-red-500'
                : 'text-muted-foreground'
            }`}
          >
            {instrument.available &&
              (isPositive ? (
                <TrendingUp className="h-3 w-3" />
              ) : (
                <TrendingDown className="h-3 w-3" />
              ))}
            {formatChange(instrument.change24hPercent)}
          </p>
        </div>
      </button>

      {showChart &&
        createPortal(
          <div
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
            className="w-80 rounded-lg border bg-card p-3 shadow-xl"
          >
            <MarketChartPopover
              symbol={instrument.symbol}
              name={instrument.name}
              isOpen={showChart}
            />
          </div>,
          document.body
        )}
    </>
  );
};

export default MarketTickerItem;
