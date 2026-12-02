// NetInfo is a native module. Use the library's official Jest mock; individual tests
// override `addEventListener` when they need to drive connectivity changes.
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

// expo-sqlite is native. App tests run the real engine on Node's built-in SQLite
// (an in-memory database per connection) through the same driver interface.
jest.mock('@smartsense/database/expo', () => ({
  openExpoDatabase: jest
    .requireActual('../../packages/database/testing/nodeSqlite')
    .openNodeSqlite(),
}));

require('../../packages/ui/testing/mockDatePicker.js');

// expo-crypto, the image picker and the file system are native; tests use Node or stubs.
jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  getMediaLibraryPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { document: '' },
}));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn() }));
// No recognizer in tests: the survey falls back to typing, as on a phone without one.
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => false,
    supportsOnDeviceRecognition: () => false,
    getSupportedLocales: async () => ({ locales: [], installedLocales: [] }),
    requestPermissionsAsync: async () => ({ granted: false }),
    addListener: () => ({ remove: () => undefined }),
    start: jest.fn(),
    stop: jest.fn(),
  },
}));

// Keep test output readable; this also exercises the EXPO_PUBLIC_LOG_LEVEL config path.
process.env.EXPO_PUBLIC_LOG_LEVEL = 'warn';
