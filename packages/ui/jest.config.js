/** @type {import('jest').Config} */
module.exports = {
  displayName: 'ui',
  preset: 'jest-expo/android',
  roots: ['<rootDir>/src'],
  setupFiles: ['<rootDir>/testing/mockDatePicker.js'],
  // The first React Native render in a worker includes a cold Babel transform.
  testTimeout: 30000,
};
