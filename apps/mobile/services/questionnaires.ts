import { randomUUID } from 'expo-crypto';

import { type ConversationContext, createResponseStore } from '@smartsense/questionnaire';

import { chwCatalogs } from '@/questionnaires/chw/catalogs';
import { chwQuestionnaire } from '@/questionnaires/chw/definition';
import { chwValidators } from '@/questionnaires/chw/validators';

import { database } from './database';

/** Stores CHW drafts and completed responses in the app's local database. */
export const questionnaireStore = createResponseStore({
  database,
  validators: chwValidators,
  catalogs: chwCatalogs,
  // Hermes has no Web Crypto, so ids come from the native expo-crypto module.
  generateId: randomUUID,
});

/**
 * Everything the questionnaire engine needs to run the CHW survey. Instance ids are
 * UUIDs and become each individual's `individual_code`; they never change once created.
 */
export const chwContext: ConversationContext = {
  definition: chwQuestionnaire,
  validators: chwValidators,
  catalogs: chwCatalogs,
  generateInstanceId: randomUUID,
};
