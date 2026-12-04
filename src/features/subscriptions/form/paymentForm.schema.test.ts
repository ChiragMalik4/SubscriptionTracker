import {
  createInitialPaymentValues,
  createPaymentFormValues,
  validateInitialPaymentForm,
  validatePaymentForm,
} from './paymentForm.schema';

const today = '2026-03-05';

describe('validateInitialPaymentForm', () => {
  it('requires an explicit answer: adding a subscription never assumes it was paid', () => {
    expect(validateInitialPaymentForm(createInitialPaymentValues(today), today)).toEqual({
      success: false,
      errors: { choice: 'Choose whether the first payment has been made' },
    });
  });

  it('records nothing when not paid yet', () => {
    const values = { ...createInitialPaymentValues(today), choice: 'unpaid' as const };
    expect(validateInitialPaymentForm(values, today)).toEqual({ success: true, draft: null });
  });

  it('turns a paid answer into a successful payment draft in paise', () => {
    const values = { choice: 'paid' as const, paidOn: '2026-03-01', amount: '1,499.50' };
    expect(validateInitialPaymentForm(values, today)).toEqual({
      success: true,
      draft: { status: 'paid', paidOn: '2026-03-01', amount: 149950 },
    });
  });

  it('rejects a future payment date and an invalid amount', () => {
    const values = { choice: 'paid' as const, paidOn: '2026-03-06', amount: '0' };
    expect(validateInitialPaymentForm(values, today)).toEqual({
      success: false,
      errors: {
        paidOn: 'A payment date can’t be in the future',
        amount: 'Amount must be more than ₹0',
      },
    });
  });
});

describe('payment form', () => {
  it('defaults to a successful payment of the current price on the due date', () => {
    expect(createPaymentFormValues('2026-02-07', 64900, today)).toEqual({
      dueDate: '2026-02-07',
      status: 'paid',
      date: '2026-02-07',
      amount: '649',
      note: '',
    });
    // Paying an upcoming occurrence early: dated today.
    expect(createPaymentFormValues('2026-03-07', 64900, today).date).toBe(today);
  });

  it('builds a paid draft with a payment date', () => {
    const values = { ...createPaymentFormValues('2026-02-07', 64900, today), note: ' UPI ' };
    expect(validatePaymentForm(values, today)).toEqual({
      success: true,
      draft: {
        dueDate: '2026-02-07',
        amount: 64900,
        status: 'paid',
        paidOn: '2026-02-07',
        note: 'UPI',
      },
    });
  });

  it('builds a failed draft with an attempt date and no payment date', () => {
    const values = {
      ...createPaymentFormValues('2026-02-07', 64900, today),
      status: 'failed' as const,
      date: '2026-02-08',
    };
    const result = validatePaymentForm(values, today);
    expect(result).toEqual({
      success: true,
      draft: { dueDate: '2026-02-07', amount: 64900, status: 'failed', attemptedOn: '2026-02-08' },
    });
    expect(result.success && result.draft).not.toHaveProperty('paidOn');
  });

  it('reports field errors', () => {
    const values = {
      ...createPaymentFormValues('2026-02-07', 64900, today),
      date: '2026-03-06',
      amount: 'abc',
      note: 'x'.repeat(201),
    };
    expect(validatePaymentForm(values, today)).toEqual({
      success: false,
      errors: {
        date: 'The date can’t be in the future',
        amount: 'Enter a valid amount, e.g. 649 or 649.50',
        note: 'Use 200 characters or fewer',
      },
    });
  });
});
