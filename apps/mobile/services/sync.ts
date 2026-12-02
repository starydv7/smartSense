import { randomUUID } from 'expo-crypto';

import {
  buildSubmission,
  createOutbox,
  type OutboxItem,
  type ResponseAnswers,
  type SubmissionOutcome,
  type SyncTransport,
} from '@smartsense/questionnaire';

import { database } from './database';
import { chwContext, questionnaireStore } from './questionnaires';

/**
 * Completed CHW surveys waiting to be sent. Each record gets a stable `id`, which the
 * existing `survey_rows` endpoint uses as its upsert key (`ON CONFLICT (id) DO UPDATE`),
 * so sending the same item again updates the same rows instead of duplicating them.
 */
export const outbox = createOutbox({
  database,
  generateId: randomUUID,
  recordIdKey: 'id',
  codeKey: 'individual_code',
});

/**
 * The backend transport. Not configured: the API base URL, the route paths and the
 * login/token flow are not in this repository (only the controller source was supplied),
 * so nothing is sent and completed surveys stay in the outbox as `pending`. See
 * docs/API_CONTRACT.md.
 */
export const syncTransport: SyncTransport | null = null;

export interface CompletedSurvey {
  readonly item: OutboxItem;
  readonly outcome: SubmissionOutcome;
}

/**
 * Validates and completes a draft, then queues its records for sending, in that order.
 * If completing fails nothing is queued and the draft keeps every answer. If queueing
 * fails the completed response stays in the database and is queued again on the next
 * attempt (the outbox has one row per response).
 */
export async function completeSurvey(
  responseId: string,
  answers: ResponseAnswers,
): Promise<CompletedSurvey> {
  const record = await questionnaireStore.getResponse(responseId);
  if (record?.status === 'draft') {
    await questionnaireStore.saveDraft(responseId, { answers, position: record.position });
    const completed = await questionnaireStore.completeResponse(responseId);
    if (!completed.ok) throw completed.error;
  }
  const submission = await buildSubmission(chwContext.definition, answers, {
    ...(chwContext.catalogs === undefined ? {} : { catalogs: chwContext.catalogs }),
  });
  const queued = await outbox.enqueue({
    responseId,
    questionnaireId: chwContext.definition.id,
    questionnaireVersion: chwContext.definition.version,
    submission,
  });
  if (syncTransport === null) return { item: queued, outcome: 'pending_sync' };
  await outbox.process(syncTransport);
  const item = (await outbox.get(queued.id)) ?? queued;
  return {
    item,
    outcome:
      item.status === 'synced'
        ? 'submitted'
        : item.status === 'pending'
          ? 'pending_sync'
          : 'sync_failed',
  };
}
