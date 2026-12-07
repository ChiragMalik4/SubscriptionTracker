/**
 * A raw copy of user data that SubTrack keeps on the device so a load, upgrade or import never
 * destroys data. Copies are never shown or restored in the app; exports disclose them and
 * "clear all data" removes them.
 */
export type RecoveryCopy =
  /** Subscription data that couldn't be read (wholly or partly) when it was loaded. */
  | { kind: 'damaged-data' }
  /** Subscription data as stored before an app update upgraded its format. */
  | { kind: 'pre-upgrade'; fromVersion: number }
  /** Subscription data replaced by imports: the most recent snapshots, newest first. */
  | { kind: 'pre-import'; takenAt: (string | null)[] }
  /** Settings that couldn't be read (wholly or partly). */
  | { kind: 'damaged-settings' }
  /** Settings saved by a newer app version, replaced by an import. */
  | { kind: 'newer-settings' };
