// @ts-check
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

/** Imports that framework-independent packages must never use. */
const frameworkModules = ['react', 'react-native', 'react-native-*', 'expo', 'expo-*', '@expo/*'];

/**
 * @param {string[]} groups module patterns to forbid
 * @param {string} message explanation shown to the developer
 */
const restrict = (groups, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ group: groups, message }] }],
});

module.exports = defineConfig([
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.expo/**',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
      '**/expo-env.d.ts',
    ],
  },
  expoConfig,
  {
    settings: {
      react: { version: '19.3' },
      'import/resolver': {
        typescript: {
          project: ['apps/*/tsconfig.json', 'packages/*/tsconfig.json'],
        },
      },
      'import/internal-regex': '^(@smartsense/|@/)',
    },
    rules: {
      'import/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index']],
          pathGroups: [
            { pattern: '@smartsense/**', group: 'internal', position: 'before' },
            { pattern: '@/**', group: 'internal', position: 'after' },
          ],
          pathGroupsExcludedImportTypes: ['builtin'],
          distinctGroup: true,
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import/no-cycle': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },

  // Architecture boundaries (see docs/ARCHITECTURE.md).
  {
    files: ['packages/**/*.{ts,tsx}'],
    rules: restrict(['mobile', '**/apps/**'], 'Shared packages must not depend on applications.'),
  },
  {
    files: ['packages/types/**/*.{ts,tsx}'],
    rules: restrict(
      ['@smartsense/*', ...frameworkModules],
      '@smartsense/types has no runtime or internal dependencies.',
    ),
  },
  {
    files: ['packages/core/**/*.{ts,tsx}'],
    rules: restrict(
      ['@smartsense/ui', '@smartsense/platform', ...frameworkModules],
      '@smartsense/core is framework-independent and may depend only on @smartsense/types.',
    ),
  },
  {
    files: ['packages/ui/**/*.{ts,tsx}'],
    rules: restrict(['@smartsense/platform'], '@smartsense/ui may depend only on core and types.'),
  },
  {
    files: ['packages/platform/**/*.{ts,tsx}'],
    rules: restrict(['@smartsense/ui'], '@smartsense/platform may depend only on core and types.'),
  },

  {
    files: ['packages/database/src/**/*.ts'],
    ignores: ['packages/database/src/**/__tests__/**'],
    rules: restrict(
      ['@smartsense/ui', '@smartsense/platform', 'react', 'react-native', 'node:*'],
      '@smartsense/database runs under React Native and depends only on core and types. Native SQLite is reached through the driver in ./expo.',
    ),
  },

  {
    files: ['packages/questionnaire/src/**/*.{ts,tsx}'],
    ignores: ['packages/questionnaire/src/**/__tests__/**'],
    rules: restrict(
      ['@smartsense/platform', 'expo', 'expo-*', 'node:*'],
      '@smartsense/questionnaire may depend only on core, types, ui and database.',
    ),
  },

  // The app logger and CLI scripts are the only places allowed to write to the console.
  {
    files: ['apps/mobile/services/logger.ts', 'scripts/**'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/__tests__/**', '**/*.test.{ts,tsx}', '**/testing/**', '**/jest.setup.js'],
    languageOptions: { globals: { jest: 'readonly', describe: 'readonly', it: 'readonly' } },
  },

  // Must stay last: turns off stylistic rules that conflict with Prettier.
  prettierConfig,
]);
