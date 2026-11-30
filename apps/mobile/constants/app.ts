export const APP_NAME = 'SmartSense';

export const APP_TAGLINE =
  'An open-source, modular React Native and Expo foundation for building reusable, offline-first mobile applications.';

/** Shared workspace packages consumed by the app, in dependency order. */
export const WORKSPACE_PACKAGES = [
  { name: '@smartsense/types', role: 'Shared types and contracts' },
  { name: '@smartsense/core', role: 'Errors, results and utilities' },
  { name: '@smartsense/platform', role: 'Platform information and capabilities' },
  { name: '@smartsense/ui', role: 'Design tokens and components' },
] as const;
