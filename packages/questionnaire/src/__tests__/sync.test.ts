import { createDatabase, type Database } from '@smartsense/database';

import { openNodeSqlite } from '../../../database/testing/nodeSqlite';
import { testDefinition, validResponse } from '../../testing/fixtures';
import type { QuestionnaireDefinition } from '../definition';
import {
  conversationSessionMigration,
  createResponseStore,
  questionnaireMigration,
} from '../storage';
import {
  buildSubmission,
  createOutbox,
  type OutboxItem,
  type SyncResult,
  type SyncTransport,
  syncOutboxMigration,
} from '../sync';

let database: Database;
let clock = Date.UTC(2026, 0, 1);
const now = () => new Date(clock);
let ids = 0;
const generateId = () => `id-${++ids}`;

beforeEach(async () => {
  ids = 0;
  clock = Date.UTC(2026, 0, 1);
  database = createDatabase({
    name: 'sync.db',
    openConnection: openNodeSqlite(),
    migrations: [
      questionnaireMigration(1),
      conversationSessionMigration(2),
      syncOutboxMigration(3),
    ],
  });
  const opened = await database.open();
  if (!opened.ok) throw opened.error;
});
afterEach(() => database.close());

const photoDefinition: QuestionnaireDefinition = {
  ...testDefinition,
  id: 'photo-form',
  sections: [
    ...testDefinition.sections,
    {
      id: 'member-photo',
      title: 'Photo',
      repeatable: true,
      questions: [
        { id: 'm-photo', type: 'photo', label: 'Photo', dbKey: 'photo', mimeTypeKey: 'photo_type' },
      ],
    },
  ],
};

async function completedResponse() {
  const store = createResponseStore({ database, now, generateId });
  const draft = await store.createDraft(testDefinition, validResponse);
  return draft.id;
}

/** A transport that answers from a script and records what it was sent. */
function scripted(results: (SyncResult | 'hang' | 'throw')[]) {
  const sent: OutboxItem[] = [];
  const transport: SyncTransport = {
    send: async (item) => {
      sent.push(item);
      const next = results.shift() ?? { ok: true };
      if (next === 'throw') throw new Error('socket closed');
      if (next === 'hang') return new Promise<SyncResult>(() => undefined);
      return next;
    },
  };
  return { transport, sent };
}

describe('buildSubmission', () => {
  // QA-SYNC-01
  it('lists photos as attachments instead of copying them into the records', async () => {
    const submission = await buildSubmission(photoDefinition, {
      ...validResponse,
      instances: [
        {
          id: 'instance-1',
          answers: {
            ...validResponse.instances[0]?.answers,
            'm-photo': {
              kind: 'photo',
              uri: 'file:///a.jpg',
              mimeType: 'image/jpeg',
              recognizedText: null,
              extractedItems: [],
              reviewed: false,
            },
          },
        },
      ],
    });
    expect(submission.records).toHaveLength(1);
    expect(submission.records[0]).toMatchObject({ photo: null, photo_type: 'image/jpeg' });
    expect(submission.attachments).toEqual([
      {
        recordIndex: 0,
        field: 'photo',
        mimeTypeField: 'photo_type',
        questionId: 'm-photo',
        uri: 'file:///a.jpg',
        mimeType: 'image/jpeg',
      },
    ]);
  });
});

describe('outbox', () => {
  const records = [
    { individual_code: 'p1', name: 'A' },
    { individual_code: 'p2', name: 'B' },
  ];
  const enqueue = async (
    outbox: ReturnType<typeof createOutbox>,
    responseId: string,
    list = records,
  ) =>
    outbox.enqueue({
      responseId,
      questionnaireId: 'test-form',
      questionnaireVersion: 1,
      submission: { records: list, attachments: [] },
    });

  // QA-SYNC-02
  it('queues once per response with a record id per person, kept across corrections', async () => {
    const responseId = await completedResponse();
    const outbox = createOutbox({ database, generateId, now, codeKey: 'individual_code' });
    const first = await enqueue(outbox, responseId);
    expect(first.status).toBe('pending');
    const recordIds = first.records.map((record) => record.id);
    expect(new Set(recordIds).size).toBe(2);

    const again = await enqueue(outbox, responseId, [
      { individual_code: 'p2', name: 'B corrected' },
      { individual_code: 'p1', name: 'A' },
    ]);
    expect(again.id).toBe(first.id);
    expect(await outbox.list()).toHaveLength(1);
    expect(again.records.map((r) => [r.individual_code, r.id])).toEqual([
      ['p2', recordIds[1]],
      ['p1', recordIds[0]],
    ]);
  });

  // QA-SYNC-03
  it('marks an accepted item synced and never deletes it', async () => {
    const outbox = createOutbox({ database, generateId, now });
    const item = await enqueue(outbox, await completedResponse());
    const { transport, sent } = scripted([{ ok: true }]);
    await expect(outbox.process(transport)).resolves.toEqual({
      attempted: 1,
      synced: 1,
      failed: 0,
    });
    expect(sent).toHaveLength(1);
    await expect(outbox.get(item.id)).resolves.toMatchObject({ status: 'synced', attempts: 1 });
    // Nothing left to send.
    await expect(outbox.process(transport)).resolves.toMatchObject({ attempted: 0 });
  });

  // QA-SYNC-04 (duplicate submission after a timeout)
  it('retries a timed-out item later with the same idempotency key and record ids', async () => {
    const outbox = createOutbox({ database, generateId, now });
    const item = await enqueue(outbox, await completedResponse());
    const { transport, sent } = scripted(['hang', { ok: true }]);
    await expect(outbox.process(transport, { timeoutMs: 10 })).resolves.toMatchObject({
      failed: 1,
    });
    const waiting = await outbox.get(item.id);
    expect(waiting).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: expect.stringMatching(/^timeout/),
    });
    // Not due yet: backoff.
    await expect(outbox.process(transport)).resolves.toMatchObject({ attempted: 0 });
    clock += 31_000;
    await expect(outbox.process(transport)).resolves.toMatchObject({ synced: 1 });
    expect(sent.map((s) => s.id)).toEqual([item.id, item.id]);
    expect(sent[1]?.records.map((r) => r.id)).toEqual(sent[0]?.records.map((r) => r.id));
  });

  // QA-SYNC-05
  it('waits for login after an auth failure and for a person after a rejection', async () => {
    const outbox = createOutbox({ database, generateId, now });
    const a = await enqueue(outbox, await completedResponse());
    const b = await enqueue(outbox, await completedResponse());
    const { transport } = scripted([
      { ok: false, failure: 'auth', message: 'token expired' },
      { ok: false, failure: 'rejected', message: 'validation' },
    ]);
    await outbox.process(transport);
    await expect(outbox.get(a.id)).resolves.toMatchObject({ status: 'auth_required' });
    await expect(outbox.get(b.id)).resolves.toMatchObject({ status: 'rejected' });
    clock += 3_600_000;
    await expect(outbox.process(transport)).resolves.toMatchObject({ attempted: 0 });
    await expect(outbox.retry(a.id)).resolves.toMatchObject({ status: 'pending', attempts: 0 });
  });

  // QA-SYNC-06
  it('gives up after maxAttempts temporary failures, keeping the data', async () => {
    const outbox = createOutbox({ database, generateId, now, backoffMs: () => 0 });
    const item = await enqueue(outbox, await completedResponse());
    const { transport } = scripted(['throw', 'throw']);
    await outbox.process(transport, { maxAttempts: 2 });
    await outbox.process(transport, { maxAttempts: 2 });
    await expect(outbox.get(item.id)).resolves.toMatchObject({
      status: 'failed',
      attempts: 2,
      records: item.records,
    });
  });

  // QA-SYNC-07
  it('recovers items left sending by a crash, and refuses to change an item while it is sent', async () => {
    const outbox = createOutbox({ database, generateId, now });
    const responseId = await completedResponse();
    const item = await enqueue(outbox, responseId);
    await database.run(`UPDATE sync_outbox SET status = 'sending' WHERE id = ?`, [item.id]);
    await expect(enqueue(outbox, responseId)).rejects.toMatchObject({ kind: 'version_conflict' });
    await expect(outbox.recoverInterrupted()).resolves.toBe(1);
    await expect(outbox.get(item.id)).resolves.toMatchObject({ status: 'pending' });
  });

  // QA-SYNC-08
  it('runs one processing pass at a time', async () => {
    const outbox = createOutbox({ database, generateId, now });
    await enqueue(outbox, await completedResponse());
    const { transport, sent } = scripted([{ ok: true }]);
    const [one, two] = await Promise.all([outbox.process(transport), outbox.process(transport)]);
    expect(one).toBe(two);
    expect(sent).toHaveLength(1);
  });
});

describe('conversation sessions', () => {
  // QA-PERSIST-05
  it('saves the conversation position with the answers in one transaction', async () => {
    const store = createResponseStore({ database, now, generateId });
    const draft = await store.createDraft(testDefinition);
    await expect(store.getConversation(draft.id)).resolves.toBeNull();
    await store.saveDraft(draft.id, {
      answers: validResponse,
      position: null,
      conversation: { format: 1, cursor: { questionId: 's-kind', instanceId: null } },
    });
    await expect(store.getConversation(draft.id)).resolves.toEqual({
      format: 1,
      cursor: { questionId: 's-kind', instanceId: null },
    });
    // An invalid snapshot is rejected and nothing is written, including the position.
    await expect(
      store.saveDraft(draft.id, {
        answers: { shared: { unknown: 1 }, instances: [] },
        position: null,
        conversation: { format: 1, cursor: null },
      }),
    ).rejects.toThrow();
    await expect(store.getConversation(draft.id)).resolves.toMatchObject({
      cursor: { questionId: 's-kind' },
    });
    // Deleting the draft deletes its position.
    await store.deleteResponse(draft.id);
    await expect(store.getConversation(draft.id)).resolves.toBeNull();
  });
});
