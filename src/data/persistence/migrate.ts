/**
 * Versioned-data migration foundation. Each persisted collection declares a current version and
 * a map of step migrations keyed by the version they upgrade *from* (`1` upgrades v1 → v2).
 */

export type Migration = (data: unknown) => unknown;

/** Keyed by source version. */
export type MigrationMap = Readonly<Record<number, Migration>>;

/** Stored data is newer than this app understands (e.g. after a downgrade). Never overwrite it. */
export class UnsupportedDataVersionError extends Error {
  constructor(
    readonly storedVersion: number,
    readonly supportedVersion: number,
  ) {
    super(
      `Stored data version ${storedVersion} is newer than supported version ${supportedVersion}.`,
    );
    this.name = 'UnsupportedDataVersionError';
  }
}

export class MissingMigrationError extends Error {
  constructor(readonly fromVersion: number) {
    super(`No migration registered from version ${fromVersion}.`);
    this.name = 'MissingMigrationError';
  }
}

/** Applies step migrations from `fromVersion` up to `toVersion`. */
export function migrate(
  data: unknown,
  fromVersion: number,
  toVersion: number,
  migrations: MigrationMap,
): unknown {
  if (fromVersion > toVersion) {
    throw new UnsupportedDataVersionError(fromVersion, toVersion);
  }
  let current = data;
  for (let version = fromVersion; version < toVersion; version += 1) {
    const step = migrations[version];
    if (!step) throw new MissingMigrationError(version);
    current = step(current);
  }
  return current;
}
