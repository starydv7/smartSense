/**
 * Root Jest entry point. Each workspace owns its own config and environment;
 * `pnpm test` runs all of them in one process.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  projects: [
    '<rootDir>/packages/core',
    '<rootDir>/packages/platform',
    '<rootDir>/packages/ui',
    '<rootDir>/apps/mobile',
  ],
};
