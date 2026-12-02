import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Expo app configuration. Native `android/` and `ios/` folders are generated from
 * this file with `expo prebuild` (Continuous Native Generation) and are not committed.
 *
 * NOTE: `android.package` and `ios.bundleIdentifier` are placeholders. Replace them
 * with identifiers owned by the publishing organization before any store release;
 * they cannot be changed after publishing.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'SmartSense',
  slug: 'smartsense',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'smartsense',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.smartsense.mobile',
  },
  android: {
    package: 'com.smartsense.mobile',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/images/adaptive-icon.png',
      backgroundColor: '#0F766E',
    },
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    '@react-native-community/datetimepicker',
    [
      'expo-speech-recognition',
      {
        microphonePermission: 'SmartSense listens to your spoken survey answers.',
        speechRecognitionPermission: 'SmartSense turns your spoken survey answers into text.',
      },
    ],
    [
      'expo-image-picker',
      {
        cameraPermission: 'SmartSense uses the camera to photograph prescriptions.',
        photosPermission: 'SmartSense lets you choose a prescription photo from your gallery.',
        microphonePermission: false,
      },
    ],
  ],
  experiments: {
    // Generates route types into .expo/types so `router.push` and `<Link>` hrefs are checked.
    typedRoutes: true,
  },
  // EAS Build project (account "starydv7"). EAS cannot write this into a dynamic config itself.
  owner: 'starydv7',
  extra: {
    ...config.extra,
    eas: { projectId: '9ce22790-4c9c-4245-8cb6-2f3a3ec0d931' },
  },
});
