import { type ReactNode, useEffect } from 'react';

import { type AppError, invariant } from '@smartsense/core';
import type { AppErrorShape, Result } from '@smartsense/types';
import { ErrorView, LoadingState, Screen } from '@smartsense/ui';

import type { AppConfig } from '@/config/appConfig';
import { type AppStartup, initializeApp } from '@/services/initializeApp';
import { useAppStore, useInitialization } from '@/state/appStore';

/** Validated application configuration. Available to everything inside `AppBootstrap`. */
export function useAppConfig(): AppConfig {
  const config = useAppStore((state) => state.config);
  invariant(config !== null, 'useAppConfig must be used inside AppBootstrap.');
  return config;
}

export interface AppBootstrapProps {
  readonly children: ReactNode;
  readonly initialize?: () => Promise<Result<AppStartup, AppError>>;
}

interface StartupFailureCopy {
  readonly title: string;
  readonly message: string;
}

/**
 * User-facing guidance for startup failures. Error messages from configuration and
 * the database never contain values or raw SQL, so they are shown in development only
 * as extra detail.
 */
function describeStartupFailure(error: AppErrorShape): StartupFailureCopy {
  const copy =
    error.code === 'DATABASE'
      ? {
          title: 'Local data could not be opened',
          message:
            'Your data has not been deleted. Close SmartSense completely and open it again. If this keeps happening, contact whoever supports SmartSense for you before reinstalling: reinstalling removes the data stored on this device.',
        }
      : { title: 'SmartSense could not start', message: 'The app is not configured correctly.' };
  return __DEV__ ? { ...copy, message: `${copy.message}\n\nDetails: ${error.message}` } : copy;
}

/**
 * Runs startup once, shows a loading state until it finishes, and renders a
 * fallback instead of the app when startup fails.
 */
export function AppBootstrap({ children, initialize = initializeApp }: AppBootstrapProps) {
  const initialization = useInitialization();
  const completeInitialization = useAppStore((state) => state.completeInitialization);

  useEffect(() => {
    let active = true;
    void initialize().then((result) => {
      if (active) completeInitialization(result);
    });
    return () => {
      active = false;
    };
  }, [initialize, completeInitialization]);

  if (initialization.status === 'failed') {
    const { title, message } = describeStartupFailure(initialization.error);
    return (
      <Screen>
        <ErrorView title={title} message={message} />
      </Screen>
    );
  }

  if (initialization.status === 'pending') {
    return (
      <Screen>
        <LoadingState message="Starting SmartSense" />
      </Screen>
    );
  }

  return children;
}
