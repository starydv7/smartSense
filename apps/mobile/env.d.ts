/// <reference types="expo/types" />

// Committed counterpart of the generated (git-ignored) `expo-env.d.ts`, so type
// checking works in CI without running the Expo CLI first.

declare namespace NodeJS {
  interface ProcessEnv {
    /** Deployment environment: "development" | "preview" | "production". */
    readonly EXPO_PUBLIC_APP_ENV?: string;
    /** Minimum log level: "debug" | "info" | "warn" | "error". */
    readonly EXPO_PUBLIC_LOG_LEVEL?: string;
  }
}
