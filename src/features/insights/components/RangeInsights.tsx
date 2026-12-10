import { useInsights } from '../hooks/useInsights';
import { type InsightsRange } from '../insights';
import { CategoryBreakdown } from './CategoryBreakdown';
import { SpendSummaryCard } from './SpendSummaryCard';
import { TrendCard } from './TrendCard';

/** The multi-month ranges (3 and 12 months): period-to-date totals, unchanged by month history. */
export function RangeInsights({ range }: { range: Exclude<InsightsRange, 'month'> }) {
  const insights = useInsights(range);
  return (
    <>
      <SpendSummaryCard
        current={insights.current}
        previous={insights.previous}
        total={insights.total}
        previousTotal={insights.previousTotal}
        change={insights.change}
        comparedWith={`the same span ${insights.months} months earlier`}
        expected={insights.expected}
        chart={insights.chart}
      />
      <CategoryBreakdown categories={insights.categories} />
      <TrendCard trend={insights.trend} />
    </>
  );
}
