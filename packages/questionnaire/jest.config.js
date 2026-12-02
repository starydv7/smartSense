/** @type {import('jest').Config} */
module.exports = {
  displayName: 'questionnaire',
  preset: 'jest-expo/android',
  roots: ['<rootDir>/src'],
  setupFiles: ['<rootDir>/../ui/testing/mockDatePicker.js'],
};
