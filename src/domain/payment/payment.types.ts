import { type IsoDate } from '@/domain/date/isoDate';
import { type CurrencyCode, type MinorUnits } from '@/domain/money/money';
import { type SubscriptionCategory } from '@/domain/subscription/subscription';

/**
 * How a payment attempt ended. Only `paid` means money moved, so only it carries `paidOn`; a
 * `failed` attempt carries `attemptedOn` instead and never counts as spending.
 */
export type PaymentOutcome =
  { status: 'paid'; paidOn: IsoDate } | { status: 'failed'; attemptedOn: IsoDate };

export type PaymentStatus = PaymentOutcome['status'];

/** A recorded payment attempt. Snapshots keep history intact when the subscription changes. */
export type Payment = {
  id: string;
  subscriptionId: string;
  /** The billing occurrence this attempt is for: a date on the subscription's schedule. */
  dueDate: IsoDate;
  /** Amount paid or attempted, in minor units of `currency` — a snapshot, not the current price. */
  amount: MinorUnits;
  /** Currency of `amount`: the subscription's when recorded (kept if the subscription changes). */
  currency: CurrencyCode;
  /** Subscription name and category when recorded (survive renames, recategorising, deletion). */
  subscriptionName: string;
  category: SubscriptionCategory;
  note?: string;
  /** ISO 8601 timestamps (audit metadata). */
  createdAt: string;
  updatedAt: string;
} & PaymentOutcome;

export type PaidPayment = Extract<Payment, { status: 'paid' }>;
export type FailedPayment = Extract<Payment, { status: 'failed' }>;

/** The initial payment entered with a new subscription; its occurrence is derived. */
export type InitialPaymentDraft = { amount: MinorUnits; note?: string } & PaymentOutcome;

/** What the user enters to record a payment; ids, snapshots and timestamps are added on save. */
export type PaymentDraft = InitialPaymentDraft & { dueDate: IsoDate };
