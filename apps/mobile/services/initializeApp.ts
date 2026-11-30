import type { AppError, ConfigurableLogger } from '@smartsense/core';
import type { DatabaseError, DatabaseInfo } from '@smartsense/database';
import type { Result } from '@smartsense/types';

import { type AppConfig, loadAppConfig } from '@/config/appConfig';

import { database } from './database';
import { installGlobalErrorHandler } from './errorReporting';
import { logger as appLogger } from './logger';

export interface AppStartup {
  readonly config: AppConfig;
  readonly database: DatabaseInfo;
}

export interface InitializeAppDependencies {
  readonly loadConfig?: () => Result<AppConfig, AppError>;
  readonly openDatabase?: () => Promise<Result<DatabaseInfo, DatabaseError>>;
  readonly logger?: ConfigurableLogger;
}

let globalHandlerInstalled = false;

/**
 * Runs startup steps in order: validate configuration, apply the log level, install
 * the global error handler, and open the local database (applying migrations).
 * Requests no permissions and makes no network calls, so it works offline.
 */
export async function initializeApp({
  loadConfig = loadAppConfig,
  openDatabase = () => database.open(),
  logger = appLogger,
}: InitializeAppDependencies = {}): Promise<Result<AppStartup, AppError>> {
  if (!globalHandlerInstalled) {
    installGlobalErrorHandler(logger);
    globalHandlerInstalled = true;
  }

  const config = loadConfig();
  if (!config.ok) {
    logger.error('Configuration is invalid', { issues: config.error.details?.issues });
    return config;
  }
  logger.setMinLevel(config.value.logLevel);

  const opened = await openDatabase();
  if (!opened.ok) {
    logger.error('Local database is unavailable', { kind: opened.error.kind });
    return opened;
  }

  logger.info('SmartSense initialized', {
    appEnv: config.value.appEnv,
    schemaVersion: opened.value.schemaVersion,
  });
  return { ok: true, value: { config: config.value, database: opened.value } };
}
