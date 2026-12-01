import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Database } from '@smartsense/database';

import {
  openQuestionnaireDatabase,
  testDefinition,
  validMember,
  validResponse,
  validShared,
} from '../../testing/fixtures';
import type { QuestionnaireDefinition, ResponseAnswers } from '../definition';
import {
  createDraftAutosave,
  createResponseStore,
  getResponseStage,
  RESPONSES_EXPORT_FORMAT,
} from '../storage';

let database: Database;
let clock = 0;
const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++));
let ids = 0;
const generateId = () => `r${++ids}`;

beforeEach(async () => {
  database = await openQuestionnaireDatabase();
});

afterEach(() => database.close());

const store = () => createResponseStore({ database, now, generateId });

describe('drafts', () => {
  it('creates, saves, restores, lists and deletes drafts with timestamps and version', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition);
    expect(draft).toMatchObject({
      questionnaireId: 'test-form',
      questionnaireVersion: 1,
      status: 'draft',
      answers: { shared: {}, instances: [] },
      position: null,
      completedAt: null,
    });

    const position = { sectionId: 'member-basics', instanceId: 'instance-1' };
    const answers: ResponseAnswers = {
      shared: validShared,
      instances: [{ id: 'instance-1', answers: { 'm-name': 'Ann' } }],
    };
    const saved = await responses.saveDraft(draft.id, { answers, position });
    expect(saved.updatedAt > draft.updatedAt).toBe(true);
    expect(saved.createdAt).toBe(draft.createdAt);

    await expect(responses.getResponse(draft.id)).resolves.toMatchObject({ answers, position });
    await expect(responses.findLatestDraft('test-form')).resolves.toMatchObject({ id: draft.id });
    await expect(responses.listResponses({ status: 'completed' })).resolves.toEqual([]);
    await expect(responses.deleteResponse(draft.id)).resolves.toBe(true);
    await expect(responses.getResponse(draft.id)).resolves.toBeNull();
  });

  it('keeps separate responses (households) fully independent', async () => {
    const responses = store();
    const a = await responses.createDraft(testDefinition);
    const b = await responses.createDraft(testDefinition);
    await responses.saveDraft(a.id, {
      answers: { shared: { 's-name': 'North' }, instances: [] },
      position: null,
    });
    await responses.saveDraft(b.id, {
      answers: { shared: { 's-name': 'South' }, instances: [] },
      position: null,
    });
    await expect(responses.getResponse(a.id)).resolves.toMatchObject({
      answers: { shared: { 's-name': 'North' } },
    });
    await expect(responses.getResponse(b.id)).resolves.toMatchObject({
      answers: { shared: { 's-name': 'South' } },
    });
  });

  it('rejects answers and positions that do not fit the definition', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition);
    const save = (answers: unknown, position: unknown = null) =>
      responses.saveDraft(draft.id, { answers, position } as never);
    await expect(save({ shared: { ghost: 'x' }, instances: [] })).rejects.toMatchObject({
      kind: 'invalid_answers',
    });
    await expect(save({ shared: { 's-count': '3' }, instances: [] })).rejects.toMatchObject({
      kind: 'invalid_answers',
    });
    await expect(
      save({ shared: {}, instances: [] }, { sectionId: 'nowhere', instanceId: null }),
    ).rejects.toMatchObject({
      kind: 'invalid_answers',
    });
    await expect(
      save({ shared: {}, instances: [] }, { sectionId: 'member-basics', instanceId: 'ghost' }),
    ).rejects.toMatchObject({
      kind: 'invalid_answers',
    });
    await expect(
      responses.saveDraft('missing', { answers: validResponse, position: null }),
    ).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('surfaces database failures', async () => {
    const responses = store();
    await database.close();
    await expect(responses.createDraft(testDefinition)).rejects.toMatchObject({
      code: 'DATABASE',
      kind: 'not_ready',
    });
  });
});

describe('review, correction and submission', () => {
  it('tracks in-progress, ready and completed stages', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition, {
      shared: { 's-name': 'North' },
      instances: [],
    });
    expect(getResponseStage(testDefinition, draft)).toBe('in_progress');
    const ready = await responses.saveDraft(draft.id, { answers: validResponse, position: null });
    expect(getResponseStage(testDefinition, ready)).toBe('ready');
    const completed = await responses.completeResponse(draft.id);
    expect(completed.ok && getResponseStage(testDefinition, completed.value)).toBe('completed');
  });

  it('refuses to complete while applicable answers are missing or invalid, listing each problem', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition, {
      shared: { ...validShared, 's-count': 99 },
      instances: [{ id: 'instance-1', answers: { 'm-name': 'Ann' } }],
    });
    const result = await responses.completeResponse(draft.id);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('incomplete');
      expect(result.error.answerErrors.map((e) => [e.questionId, e.instanceId, e.code])).toEqual([
        ['s-count', null, 'max'],
        ['m-age', 'instance-1', 'required'],
        ['m-items', 'instance-1', 'required'],
      ]);
    }
    await expect(responses.getResponse(draft.id)).resolves.toMatchObject({ status: 'draft' });

    // After correction, validation runs again and completion succeeds.
    await responses.saveDraft(draft.id, {
      answers: { shared: validShared, instances: [{ id: 'instance-1', answers: validMember }] },
      position: null,
    });
    await expect(responses.completeResponse(draft.id)).resolves.toMatchObject({
      ok: true,
      value: { status: 'completed' },
    });
  });

  it('submits only applicable answers and keeps inactive ones separately', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition, {
      shared: { ...validShared, 's-note': 'stale' },
      instances: [{ id: 'instance-1', answers: { ...validMember, 'm-items-other': 'stale too' } }],
    });
    const result = await responses.completeResponse(draft.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.answers).toEqual({
      shared: validShared,
      instances: [{ id: 'instance-1', answers: validMember }],
    });
    expect(result.value.inactiveAnswers).toEqual({
      shared: { 's-note': 'stale' },
      instances: [{ id: 'instance-1', answers: { 'm-items-other': 'stale too' } }],
    });
    await expect(
      responses.saveDraft(draft.id, { answers: validResponse, position: null }),
    ).rejects.toMatchObject({
      kind: 'not_editable',
    });
  });

  it('reopens a completed response for correction with inactive answers restored', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition, {
      shared: { ...validShared, 's-note': 'stale' },
      instances: [{ id: 'instance-1', answers: validMember }],
    });
    await responses.completeResponse(draft.id);
    const reopened = await responses.reopenResponse(draft.id);
    expect(reopened).toMatchObject({ status: 'draft', completedAt: null });
    expect(reopened.answers.shared).toEqual({ ...validShared, 's-note': 'stale' });
    expect(reopened.inactiveAnswers).toEqual({ shared: {}, instances: [] });
  });
});

describe('versioning', () => {
  const v2: QuestionnaireDefinition = {
    schemaVersion: 1,
    id: 'test-form',
    version: 2,
    title: 'Test form v2',
    sections: [
      {
        id: 'only',
        title: 'Only',
        questions: [{ id: 'nickname', type: 'text', label: 'Nickname' }],
      },
    ],
  };

  it('keeps every response tied to the definition version it was created with', async () => {
    const responses = store();
    const old = await responses.createDraft(testDefinition, {
      shared: { 's-name': 'North' },
      instances: [],
    });
    const current = await responses.createDraft(v2);

    const opened = await responses.openResponse(old.id);
    expect(opened.definition).toEqual(testDefinition);
    expect((await responses.openResponse(current.id)).definition.version).toBe(2);
    // v1 answers are not reinterpreted by v2, which has no such question.
    await expect(
      responses.saveDraft(current.id, {
        answers: { shared: { 's-name': 'North' }, instances: [] },
        position: null,
      }),
    ).rejects.toMatchObject({ kind: 'invalid_answers' });
  });

  it('rejects a changed definition published under an existing version', async () => {
    const responses = store();
    await responses.saveDefinition(testDefinition);
    await responses.saveDefinition(testDefinition);
    await expect(
      responses.saveDefinition({ ...testDefinition, title: 'Edited without a version bump' }),
    ).rejects.toMatchObject({
      kind: 'version_conflict',
    });
    await expect(responses.getDefinition('test-form', 1)).resolves.toEqual(testDefinition);
  });
});

describe('autosave and resume', () => {
  it('debounces typing into a single write of the latest answers', async () => {
    jest.useFakeTimers();
    try {
      const responses = store();
      const draft = await responses.createDraft(testDefinition);
      const save = jest.spyOn(responses, 'saveDraft');
      const autosave = createDraftAutosave(responses, draft.id, { delayMs: 500 });
      for (const text of ['N', 'No', 'North']) {
        autosave.update({ answers: { shared: { 's-name': text }, instances: [] }, position: null });
        await jest.advanceTimersByTimeAsync(100);
      }
      expect(save).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(500);
      await autosave.flush();
      expect(save).toHaveBeenCalledTimes(1);
      await expect(responses.getResponse(draft.id)).resolves.toMatchObject({
        answers: { shared: { 's-name': 'North' } },
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports save failures and keeps the unsaved snapshot', async () => {
    const responses = store();
    const draft = await responses.createDraft(testDefinition);
    const errors: string[] = [];
    const autosave = createDraftAutosave(responses, draft.id, {
      delayMs: 1,
      onError: (e) => errors.push(e.message),
    });
    await database.close();
    autosave.update({ answers: validResponse, position: null });
    await expect(autosave.flush()).resolves.toMatchObject({
      status: 'error',
      hasUnsavedChanges: true,
    });
    expect(errors).toEqual(['The local database is not open yet.']);
  });

  it('recovers a draft with every member after the app restarts', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'smartsense-questionnaire-'));
    const file = join(directory, 'app.db');
    try {
      const first = await openQuestionnaireDatabase(file);
      const before = createResponseStore({ database: first, generateId });
      const draft = await before.createDraft(testDefinition);
      const autosave = createDraftAutosave(before, draft.id, { delayMs: 10 });
      const position = { sectionId: 'member-details', instanceId: 'instance-2' };
      autosave.update({ answers: validResponse, position });
      await autosave.flush();
      // Simulates the app being closed: the connection ends and everything is recreated.
      await first.close();

      const second = await openQuestionnaireDatabase(file);
      const after = createResponseStore({ database: second });
      await expect(after.findLatestDraft('test-form')).resolves.toMatchObject({
        id: draft.id,
        answers: validResponse,
        position,
      });
      await expect(after.openResponse(draft.id)).resolves.toMatchObject({
        definition: testDefinition,
      });
      await second.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('export and import', () => {
  it('round-trips responses with their definitions through JSON', async () => {
    const source = store();
    const draft = await source.createDraft(testDefinition, {
      shared: { 's-name': 'North' },
      instances: [],
    });
    const done = await source.createDraft(testDefinition, validResponse);
    await source.completeResponse(done.id);
    const exported = await source.exportResponses();
    expect(exported).toMatchObject({
      format: RESPONSES_EXPORT_FORMAT,
      formatVersion: 1,
      definitions: [testDefinition],
    });

    const targetDb = await openQuestionnaireDatabase();
    const target = createResponseStore({ database: targetDb });
    await expect(target.importResponses(JSON.stringify(exported))).resolves.toEqual({
      imported: 2,
      skipped: 0,
    });
    await expect(target.getResponse(draft.id)).resolves.toMatchObject({ questionnaireVersion: 1 });
    await expect(target.getResponse(done.id)).resolves.toMatchObject({
      status: 'completed',
      answers: validResponse,
    });
    await expect(target.importResponses(exported)).rejects.toMatchObject({
      kind: 'invalid_import',
    });
    await expect(target.importResponses(exported, { onConflict: 'skip' })).resolves.toEqual({
      imported: 0,
      skipped: 2,
    });
    await targetDb.close();
  });

  it('rejects malformed imports without importing anything', async () => {
    const responses = store();
    const response = {
      id: 'x1',
      questionnaireId: 'test-form',
      questionnaireVersion: 1,
      status: 'draft',
      answers: { shared: { 's-name': 'North' }, instances: [] },
      inactiveAnswers: null,
      position: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      completedAt: null,
    };
    const file = (responsesList: unknown[]) => ({
      format: RESPONSES_EXPORT_FORMAT,
      formatVersion: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      definitions: [testDefinition],
      responses: responsesList,
    });

    await expect(responses.importResponses('{ nope')).rejects.toMatchObject({
      message: 'The file is not valid JSON. Nothing was imported.',
    });
    await expect(
      responses.importResponses({ ...file([]), formatVersion: 9 }),
    ).rejects.toMatchObject({ kind: 'invalid_import' });

    const bad = await responses
      .importResponses(
        file([
          response,
          { ...response, id: 'x2', answers: { shared: { ghost: 1 }, instances: [] } },
          { ...response, id: 'x3', questionnaireVersion: 5 },
          { ...response, id: 'x4', status: 'completed', completedAt: null },
          { ...response, id: 'x5', script: 'alert(1)' },
        ]),
      )
      .catch((error: unknown) => error);
    expect(bad).toMatchObject({ kind: 'invalid_import' });
    expect((bad as { issues: { path: string }[] }).issues.map((i) => i.path)).toEqual([
      'responses[1].answers.shared.ghost',
      'responses[2]',
      'responses[3].completedAt',
      'responses[4].script',
    ]);
    // Nothing from the failed import exists, not even its definition.
    await expect(responses.listResponses()).resolves.toEqual([]);
    await expect(responses.getDefinition('test-form', 1)).resolves.toBeNull();
  });
});
