import { migrate, MissingMigrationError, UnsupportedDataVersionError } from './migrate';

describe('migrate', () => {
  const migrations = {
    1: (data: unknown) => ({ ...(data as object), step1: true }),
    2: (data: unknown) => ({ ...(data as object), step2: true }),
  };

  it('returns data unchanged when already current', () => {
    const data = { a: 1 };
    expect(migrate(data, 3, 3, migrations)).toBe(data);
  });

  it('applies each step in order', () => {
    expect(migrate({}, 1, 3, migrations)).toEqual({ step1: true, step2: true });
    expect(migrate({}, 2, 3, migrations)).toEqual({ step2: true });
  });

  it('refuses data newer than supported', () => {
    expect(() => migrate({}, 4, 3, migrations)).toThrow(UnsupportedDataVersionError);
  });

  it('fails loudly when a step is missing', () => {
    expect(() => migrate({}, 0, 3, migrations)).toThrow(MissingMigrationError);
  });
});
