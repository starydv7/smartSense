/**
 * Root Jest entry point. Each workspace owns its own config and environment;
 * `pnpm test` runs all of them in one process.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  // A global option: per-project values are ignored when running all projects.
  // The first React Native render in each worker includes a cold Babel transform.
  testTimeout: 30000,
  projects: [
    '<rootDir>/packages/core',
    '<rootDir>/packages/database',
    '<rootDir>/packages/questionnaire',
    '<rootDir>/packages/platform',
    '<rootDir>/packages/ui',
    '<rootDir>/apps/mobile',
  ],
};
