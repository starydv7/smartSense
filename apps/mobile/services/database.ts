import { createDatabase } from '@smartsense/database';
import { openExpoDatabase } from '@smartsense/database/expo';

import { logger } from './logger';

/**
 * The app's single local database. Created once at module load; nothing is opened
 * until `initializeApp` calls `database.open()`. The file lives in the app's private
 * storage and is not encrypted at rest.
 *
 * Application tables are added by appending versioned migrations to this list.
 * There are none yet, so only the engine's migration history table exists.
 */
export const database = createDatabase({
  name: 'smartsense.db',
  openConnection: openExpoDatabase,
  migrations: [],
  logger,
});
