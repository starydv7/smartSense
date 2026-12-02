import { createDatabase } from '@smartsense/database';
import { openExpoDatabase } from '@smartsense/database/expo';
import {
  conversationSessionMigration,
  questionnaireMigration,
  syncOutboxMigration,
} from '@smartsense/questionnaire';

import { logger } from './logger';

/**
 * The app's single local database. Created once at module load; nothing is opened
 * until `initializeApp` calls `database.open()`. The file lives in the app's private
 * storage and is not encrypted at rest.
 *
 * Schema changes are added by appending versioned migrations to this list. Never edit
 * or reorder a migration that has shipped.
 */
export const database = createDatabase({
  name: 'smartsense.db',
  openConnection: openExpoDatabase,
  migrations: [questionnaireMigration(1), conversationSessionMigration(2), syncOutboxMigration(3)],
  logger,
});
