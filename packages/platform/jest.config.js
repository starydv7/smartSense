/** @type {import('jest').Config} */
module.exports = {
  displayName: 'platform',
  preset: 'jest-expo/android',
  roots: ['<rootDir>/src'],
  // The first React Native render in a worker includes a cold Babel transform.
  testTimeout: 30000,
};
