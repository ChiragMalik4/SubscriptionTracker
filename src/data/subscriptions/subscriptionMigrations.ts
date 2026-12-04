import { type MigrationMap } from '@/data/persistence/migrate';

/**
 * Version of the persisted subscriptions envelope. Bump it whenever the stored shape changes and
 * add a step below that upgrades the previous version (keyed by the version it upgrades from).
 */
export const SUBSCRIPTIONS_DATA_VERSION = 1;

export const subscriptionMigrations: MigrationMap = {
  // 1: (data) => upgradeV1ToV2(data),
};
