import { type IsoDate } from '@/domain/date/isoDate';

import { type PaidPayment, type Payment, type PaymentStatus } from './payment.types';

export const PAYMENT_STATUSES = ['paid', 'failed'] as const satisfies readonly PaymentStatus[];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  paid: 'Paid',
  failed: 'Failed',
};

export const PAYMENT_NOTE_MAX_LENGTH = 200;

/** Only successful payments mean money moved. */
export function isPaid(payment: Payment): payment is PaidPayment {
  return payment.status === 'paid';
}

/** When the attempt happened: the payment date, or the attempt date of a failed payment. */
export function paymentDate(payment: Payment): IsoDate {
  return payment.status === 'paid' ? payment.paidOn : payment.attemptedOn;
}

/** Most recent attempt first: by payment/attempt date, then due date, then when recorded. */
export function compareNewestFirst(a: Payment, b: Payment): number {
  return (
    paymentDate(b).localeCompare(paymentDate(a)) ||
    b.dueDate.localeCompare(a.dueDate) ||
    b.createdAt.localeCompare(a.createdAt) ||
    b.id.localeCompare(a.id)
  );
}

/** The date of the earliest recorded attempt (paid or failed); null without payments. */
export function earliestPaymentDate(payments: readonly Payment[]): IsoDate | null {
  let earliest: IsoDate | null = null;
  for (const payment of payments) {
    const date = paymentDate(payment);
    if (earliest === null || date < earliest) earliest = date;
  }
  return earliest;
}

/** A subscription's payment history, most recent attempt first. */
export function paymentHistory(payments: readonly Payment[], subscriptionId: string): Payment[] {
  return payments.filter((p) => p.subscriptionId === subscriptionId).sort(compareNewestFirst);
}
