// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

// Device storage is reachable only through the KeyValueStorage adapter in src/data/storage/.
const STORAGE_PACKAGES = {
  group: ['@react-native-async-storage/*'],
  message: 'Use a repository (src/data/) instead of touching device storage directly.',
};

// Local notifications are reachable only through src/notifications/.
const NOTIFICATION_PACKAGES = {
  group: ['expo-notifications'],
  message: 'Use the notifications layer (src/notifications/) instead of expo-notifications.',
};

// Device files, the document picker and the share sheet are reachable only through the backup
// files adapter (src/features/settings/backupFiles.ts).
const FILE_PACKAGES = {
  group: ['expo-file-system', 'expo-file-system/*', 'expo-document-picker', 'expo-sharing'],
  message: 'Use the backup files adapter (features/settings/backupFiles.ts) for device files.',
};

// Network access: only the exchange-rate client (src/data/exchangeRates/frankfurterClient.ts).
const NETWORK_MESSAGE = 'Only data/exchangeRates/frankfurterClient.ts may make network requests.';
const NETWORK_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'].map((name) => ({
  name,
  message: NETWORK_MESSAGE,
}));
const NETWORK_PROPERTIES = ['globalThis', 'window', 'global', 'self'].flatMap((object) =>
  NETWORK_GLOBALS.map(({ name }) => ({ object, property: name, message: NETWORK_MESSAGE })),
);

const UI_LAYERS = ['@/app/*', '@/features/*', '@/components/*', '@/theme/*', '@/theme'];

module.exports = defineConfig([
  expoConfig,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // UI and routes never touch storage: UI → hook → store → repository → storage adapter.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [STORAGE_PACKAGES, NOTIFICATION_PACKAGES, FILE_PACKAGES] },
      ],
    },
  },
  {
    // The app talks to the network in exactly one place.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/data/exchangeRates/frankfurterClient.ts'],
    rules: {
      'no-restricted-globals': ['error', ...NETWORK_GLOBALS],
      'no-restricted-properties': ['error', ...NETWORK_PROPERTIES],
    },
  },
  {
    // Architecture boundary: the domain layer is pure TypeScript.
    // It must not depend on React, React Native, Expo, or any outer layer.
    files: ['src/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-native', 'react-native-*', 'expo', 'expo-*', '@expo/*'],
              message: 'domain/ must stay framework-free (pure TypeScript).',
            },
            {
              group: [...UI_LAYERS, '@/store/*', '@/data/*', '@/config/*', '@/notifications/*'],
              message: 'domain/ must not import from outer layers.',
            },
            STORAGE_PACKAGES,
            NOTIFICATION_PACKAGES,
            FILE_PACKAGES,
          ],
        },
      ],
    },
  },
  {
    // The state layer orchestrates repositories; it may not depend on UI.
    files: ['src/store/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...UI_LAYERS, '@/notifications/*'],
              message: 'store/ must not import from UI or notifications layers.',
            },
            STORAGE_PACKAGES,
            NOTIFICATION_PACKAGES,
            FILE_PACKAGES,
          ],
        },
      ],
    },
  },
  {
    // Shared helpers (formatters, generic hooks) used by features; they never depend on them.
    files: ['src/lib/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...UI_LAYERS, '@/store/*', '@/data/*', '@/notifications/*'],
              message: 'lib/ may import only domain/ and config/ (plus React/React Native).',
            },
            STORAGE_PACKAGES,
            NOTIFICATION_PACKAGES,
            FILE_PACKAGES,
          ],
        },
      ],
    },
  },
  {
    // The data layer may not depend on UI or state layers.
    files: ['src/data/**/*.{ts,tsx}'],
    ignores: ['src/data/storage/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...UI_LAYERS, '@/store/*', '@/notifications/*'],
              message: 'data/ must not import from UI, state or notifications layers.',
            },
            STORAGE_PACKAGES,
            NOTIFICATION_PACKAGES,
            FILE_PACKAGES,
          ],
        },
      ],
    },
  },
  {
    // Storage adapters: the only place allowed to import device storage packages.
    files: ['src/data/storage/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...UI_LAYERS, '@/store/*', '@/notifications/*'],
              message: 'data/ must not import from UI, state or notifications layers.',
            },
            NOTIFICATION_PACKAGES,
            FILE_PACKAGES,
          ],
        },
      ],
    },
  },
  {
    // Notifications layer: the only place allowed to import expo-notifications. It reads state
    // (store, domain) and never depends on UI; screens use its hooks.
    files: ['src/notifications/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: UI_LAYERS,
              message: 'notifications/ must not import from UI layers.',
            },
            STORAGE_PACKAGES,
            FILE_PACKAGES,
          ],
        },
      ],
    },
  },
  {
    // The backup files adapter: the only module allowed to use the file packages.
    files: ['src/features/settings/backupFiles.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [STORAGE_PACKAGES, NOTIFICATION_PACKAGES] }],
    },
  },
  // Must be last: disables stylistic rules that conflict with Prettier.
  prettierConfig,
  {
    ignores: ['dist/*', '.expo/*', 'coverage/*', 'node_modules/*'],
  },
]);
