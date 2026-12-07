import { type BillingCycle } from '@/domain/billing/billing';
import { type IsoDate } from '@/domain/date/isoDate';
import { type CurrencyCode, type MinorUnits } from '@/domain/money/money';
import { type SubscriptionCategory, type SubscriptionStatus } from './subscription';

export type Subscription = {
  id: string;
  name: string;
  /** Price per billing cycle, in minor units of `currency`. */
  amount: MinorUnits;
  /** The currency the subscription is billed in (never converted when stored). */
  currency: CurrencyCode;
  billingCycle: BillingCycle;
  /**
   * A known billing date (usually the first charge). Every other billing date — including the
   * next one — is derived from this anchor and the cycle; it is never stored.
   */
  anchorDate: IsoDate;
  category: SubscriptionCategory;
  status: SubscriptionStatus;
  notes?: string;
  /**
   * First billing occurrence for which a payment record is expected. Earlier occurrences are
   * neither due nor overdue. Set by the repository: the current occurrence for new subscriptions,
   * the next upcoming one for subscriptions migrated from before payment tracking.
   */
  paymentsTrackedFrom: IsoDate;
  /** ISO 8601 timestamps (audit metadata, not calendar dates). */
  createdAt: string;
  updatedAt: string;
};

/** Fields the user provides; id, tracking start and timestamps are assigned by the repository. */
export type SubscriptionInput = Omit<
  Subscription,
  'id' | 'paymentsTrackedFrom' | 'createdAt' | 'updatedAt'
>;

export type SubscriptionChanges = Partial<SubscriptionInput>;
