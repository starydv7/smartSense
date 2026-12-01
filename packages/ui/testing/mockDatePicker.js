// The date picker is a native module. Tests replace it with a stub; tests that need a
// picked date spy on `DateTimePickerAndroid.open` and call its `onChange`.
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() },
}));
