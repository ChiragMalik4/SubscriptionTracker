import { type BillingCycle } from '@/domain/billing/billing';
import { type IsoDate } from '@/domain/date/isoDate';
import { type MinorUnits } from '@/domain/money/money';
import { type SubscriptionCategory, type SubscriptionStatus } from './subscription';

export type Subscription = {
  id: string;
  name: string;
  /** Price per billing cycle, in minor units (paise). */
  amount: MinorUnits;
  billingCycle: BillingCycle;
  /**
   * A known billing date (usually the first charge). Every other billing date — including the
   * next one — is derived from this anchor and the cycle; it is never stored.
   */
  anchorDate: IsoDate;
  category: SubscriptionCategory;
  status: SubscriptionStatus;
  notes?: string;
  /** ISO 8601 timestamps (audit metadata, not calendar dates). */
  createdAt: string;
  updatedAt: string;
};

/** Fields the user provides; id and timestamps are assigned by the repository. */
export type SubscriptionInput = Omit<Subscription, 'id' | 'createdAt' | 'updatedAt'>;

export type SubscriptionChanges = Partial<SubscriptionInput>;
