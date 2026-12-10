import { useRouter } from 'expo-router';

import { type IsoDate } from '@/domain/date/isoDate';

import { useMonthHistory } from '../hooks/useMonthHistory';
import { selectionFor } from '../monthHistory';
import { CategoryBreakdown } from './CategoryBreakdown';
import { MonthNavigator } from './MonthNavigator';
import { PaymentRecordList } from './PaymentRecordList';
import { SpendSummaryCard } from './SpendSummaryCard';

type MonthInsightsProps = {
  /** The chosen month (its 1st), or null to follow the current month. */
  selected: IsoDate | null;
  onSelect: (month: IsoDate | null) => void;
};

/** The "Month" range: one calendar month of payment history, browsable month by month. */
export function MonthInsights({ selected, onSelect }: MonthInsightsProps) {
  const router = useRouter();
  // One date for both the view model and navigation (`selectionFor`).
  const { history, today } = useMonthHistory(selected);

  return (
    <>
      <MonthNavigator
        month={history.month}
        isCurrent={history.isCurrent}
        previousMonth={history.previousMonth}
        nextMonth={history.nextMonth}
        canGoPrevious={history.canGoPrevious}
        canGoNext={history.canGoNext}
        onPrevious={() => onSelect(selectionFor(history.previousMonth, today))}
        onNext={() => onSelect(selectionFor(history.nextMonth, today))}
      />
      <SpendSummaryCard
        current={history.current}
        previous={history.previous}
        total={history.total}
        previousTotal={history.previousTotal}
        change={history.change}
        comparedWith={history.isCurrent ? 'the same days last month' : 'the previous month'}
        expected={history.expected}
      />
      <CategoryBreakdown categories={history.categories} />
      <PaymentRecordList
        month={history.month}
        paid={history.paid}
        failed={history.failed}
        onOpenSubscription={(id) => router.push({ pathname: '/subscription/[id]', params: { id } })}
      />
    </>
  );
}
