// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

// Device storage is reachable only through the KeyValueStorage adapter in src/data/storage/.
const STORAGE_PACKAGES = {
  group: ['@react-native-async-storage/*'],
  message: 'Use a repository (src/data/) instead of touching device storage directly.',
};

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
      'no-restricted-imports': ['error', { patterns: [STORAGE_PACKAGES] }],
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
              group: [...UI_LAYERS, '@/store/*', '@/data/*', '@/config/*'],
              message: 'domain/ must not import from outer layers.',
            },
            STORAGE_PACKAGES,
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
            { group: UI_LAYERS, message: 'store/ must not import from UI layers.' },
            STORAGE_PACKAGES,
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
              group: [...UI_LAYERS, '@/store/*', '@/data/*'],
              message: 'lib/ may import only domain/ and config/ (plus React/React Native).',
            },
            STORAGE_PACKAGES,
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
              group: [...UI_LAYERS, '@/store/*'],
              message: 'data/ must not import from UI or state layers.',
            },
            STORAGE_PACKAGES,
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
              group: [...UI_LAYERS, '@/store/*'],
              message: 'data/ must not import from UI or state layers.',
            },
          ],
        },
      ],
    },
  },
  // Must be last: disables stylistic rules that conflict with Prettier.
  prettierConfig,
  {
    ignores: ['dist/*', '.expo/*', 'coverage/*', 'node_modules/*'],
  },
]);
