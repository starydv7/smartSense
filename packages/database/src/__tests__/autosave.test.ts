import { authors, openTestDatabase } from '../../testing/fixtures';
import { type AutosaveStatus, createAutosave } from '../autosave';
import { createRepository } from '../repository';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createAutosave', () => {
  it('saves the latest value once after the inactivity delay', async () => {
    const save = jest.fn(async () => undefined);
    const autosave = createAutosave<string>({ save, delayMs: 500 });
    const statuses: AutosaveStatus[] = [];
    autosave.subscribe((state) => statuses.push(state.status));

    autosave.update('a');
    autosave.update('ab');
    await jest.advanceTimersByTimeAsync(499);
    expect(save).not.toHaveBeenCalled();
    autosave.update('abc');
    await jest.advanceTimersByTimeAsync(500);

    expect(save.mock.calls).toEqual([['abc']]);
    expect(autosave.getState()).toMatchObject({
      status: 'saved',
      hasUnsavedChanges: false,
      error: null,
    });
    expect(autosave.getState().lastSavedAt).toBeInstanceOf(Date);
    expect(statuses).toEqual(['pending', 'pending', 'pending', 'saving', 'saving', 'saved']);
  });

  it('skips writes when the value equals what was last saved', async () => {
    const save = jest.fn(async () => undefined);
    const autosave = createAutosave<number>({ save, delayMs: 100 });
    autosave.update(1);
    await autosave.flush();
    autosave.update(2);
    autosave.update(1);
    await jest.advanceTimersByTimeAsync(200);
    expect(save.mock.calls).toEqual([[1]]);
    expect(autosave.getState().status).toBe('saved');
  });

  it('never overlaps saves and never lets an older value win', async () => {
    const gates = [deferred(), deferred()];
    const saved: string[] = [];
    let call = 0;
    const autosave = createAutosave<string>({
      delayMs: 10,
      save: async (value) => {
        const gate = gates[call++];
        await gate?.promise;
        saved.push(value);
      },
    });

    autosave.update('v1');
    await jest.advanceTimersByTimeAsync(10);
    expect(autosave.getState().status).toBe('saving');

    autosave.update('v2');
    autosave.update('v3');
    await jest.advanceTimersByTimeAsync(10);
    expect(call).toBe(1);

    gates[0]?.resolve();
    gates[1]?.resolve();
    await autosave.flush();
    expect(saved).toEqual(['v1', 'v3']);
    expect(autosave.getState().status).toBe('saved');
  });

  it('keeps a failed value, reports the error, and retries on flush', async () => {
    const onError = jest.fn();
    const save = jest
      .fn()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValue(undefined);
    const autosave = createAutosave<string>({ save, delayMs: 10, onError });

    autosave.update('draft');
    await jest.advanceTimersByTimeAsync(10);
    expect(autosave.getState()).toMatchObject({ status: 'error', hasUnsavedChanges: true });
    expect(autosave.getState().error?.message).toBe('disk full');
    expect(onError).toHaveBeenCalledTimes(1);

    await expect(autosave.flush()).resolves.toMatchObject({ status: 'saved', error: null });
    expect(save.mock.calls).toEqual([['draft'], ['draft']]);
  });

  it('cancels pending saves and ignores updates after dispose', async () => {
    const save = jest.fn(async () => undefined);
    const autosave = createAutosave<string>({ save, delayMs: 10 });
    autosave.update('x');
    autosave.cancel();
    expect(autosave.getState()).toMatchObject({ status: 'idle', hasUnsavedChanges: false });
    await jest.advanceTimersByTimeAsync(50);

    autosave.dispose();
    autosave.update('y');
    await jest.advanceTimersByTimeAsync(50);
    expect(save).not.toHaveBeenCalled();
  });

  it('persists through a repository', async () => {
    jest.useRealTimers();
    const database = await openTestDatabase();
    await createRepository(database, authors).create({ id: 'a1', name: 'Ada' });
    const autosave = createAutosave<string>({
      delayMs: 5,
      save: async (name) => {
        await createRepository(database, authors).update('a1', { name });
      },
    });
    autosave.update('Ada L');
    autosave.update('Ada Lovelace');
    await autosave.flush();
    await expect(createRepository(database, authors).findById('a1')).resolves.toEqual({
      id: 'a1',
      name: 'Ada Lovelace',
    });
    await database.close();
  });
});
