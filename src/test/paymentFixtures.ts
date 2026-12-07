import { type Payment, type PaymentDraft } from '@/domain/payment/payment.types';

type FailedPayment = Extract<Payment, { status: 'failed' }>;
type PaidPayment = Extract<Payment, { status: 'paid' }>;

const base = {
  id: 'pay-1',
  subscriptionId: 'sub-1',
  dueDate: '2026-01-07',
  amount: 64900,
  currency: 'INR',
  subscriptionName: 'Netflix',
  category: 'entertainment',
  createdAt: '2026-01-07T00:00:00.000Z',
  updatedAt: '2026-01-07T00:00:00.000Z',
} as const;

/** Shared test builders. Test-only; never imported by app code. */
export function buildPaidPayment(overrides: Partial<PaidPayment> = {}): PaidPayment {
  return { ...base, status: 'paid', paidOn: overrides.dueDate ?? base.dueDate, ...overrides };
}

export function buildFailedPayment(overrides: Partial<FailedPayment> = {}): FailedPayment {
  return {
    ...base,
    status: 'failed',
    attemptedOn: overrides.dueDate ?? base.dueDate,
    ...overrides,
  };
}

export function buildPaymentDraft(overrides: Partial<PaymentDraft> = {}): PaymentDraft {
  return {
    dueDate: '2026-01-07',
    amount: 64900,
    status: 'paid',
    paidOn: '2026-01-07',
    ...overrides,
  } as PaymentDraft;
}
