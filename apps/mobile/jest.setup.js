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

// Keep test output readable; this also exercises the EXPO_PUBLIC_LOG_LEVEL config path.
process.env.EXPO_PUBLIC_LOG_LEVEL = 'warn';
