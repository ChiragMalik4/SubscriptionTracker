// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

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
              group: ['@/app/*', '@/features/*', '@/components/*', '@/store/*', '@/data/*'],
              message: 'domain/ must not import from outer layers.',
            },
          ],
        },
      ],
    },
  },
  {
    // The data layer may not depend on UI or state layers.
    files: ['src/data/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/app/*', '@/features/*', '@/components/*', '@/store/*'],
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
