import { type AppError, toAppError } from '@smartsense/core';

/**
 * - `idle`: nothing to save yet.
 * - `pending`: a change is waiting for the inactivity delay.
 * - `saving`: a save is running.
 * - `saved`: the latest change is stored.
 * - `error`: the last save failed; the unsaved value is kept for the next attempt.
 */
export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface AutosaveState {
  readonly status: AutosaveStatus;
  readonly lastSavedAt: Date | null;
  readonly error: AppError | null;
  /** True while a change has not been stored yet. */
  readonly hasUnsavedChanges: boolean;
}

export interface AutosaveOptions<T> {
  /** Persists a value, e.g. through a repository. */
  readonly save: (value: T) => Promise<void>;
  /** Inactivity before saving, in milliseconds. Defaults to 1000. */
  readonly delayMs?: number;
  /** Skips saves when the value equals the last saved one. Defaults to `Object.is`. */
  readonly isEqual?: (a: T, b: T) => boolean;
  /** Called for every failed save. */
  readonly onError?: (error: AppError) => void;
}

export interface Autosave<T> {
  /** Records the latest value and restarts the inactivity timer. */
  update(value: T): void;
  /** Saves any pending value now and resolves once everything is stored or a save fails. */
  flush(): Promise<AutosaveState>;
  /** Discards the pending value. A save already running is not interrupted. */
  cancel(): void;
  /** Cancels pending work and stops accepting updates. Call `flush()` first to keep changes. */
  dispose(): void;
  getState(): AutosaveState;
  /** Notified on every state change. Returns an unsubscribe function. */
  subscribe(listener: (state: AutosaveState) => void): () => void;
}

/**
 * Debounced, serialized saving of the latest value.
 *
 * Saves never overlap. When values arrive during a save, only the newest is saved
 * next, so an older value can never overwrite a newer one. Failed values are kept
 * and retried on the next `update` or `flush`; they are never dropped silently.
 */
export function createAutosave<T>({
  save,
  delayMs = 1000,
  isEqual = Object.is,
  onError,
}: AutosaveOptions<T>): Autosave<T> {
  let state: AutosaveState = {
    status: 'idle',
    lastSavedAt: null,
    error: null,
    hasUnsavedChanges: false,
  };
  let pending: { readonly value: T } | null = null;
  let lastSaved: { readonly value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let disposed = false;
  const listeners = new Set<(state: AutosaveState) => void>();

  const setState = (next: Partial<AutosaveState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener(state));
  };

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const settledStatus = (): AutosaveStatus => (lastSaved === null ? 'idle' : 'saved');

  const drain = (): Promise<void> => {
    running ??= (async () => {
      while (pending !== null) {
        const { value } = pending;
        pending = null;
        setState({ status: 'saving' });
        try {
          await save(value);
          lastSaved = { value };
          setState({ lastSavedAt: new Date(), error: null });
        } catch (cause) {
          const error = toAppError(cause);
          // Keep the failed value unless something newer is already waiting.
          pending ??= { value };
          setState({ status: 'error', error, hasUnsavedChanges: true });
          onError?.(error);
          return;
        }
      }
      setState({ status: 'saved', hasUnsavedChanges: false });
    })().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    update(value) {
      if (disposed) return;
      if (running === null && lastSaved !== null && isEqual(value, lastSaved.value)) {
        // Back to what is already stored: nothing to write.
        clearTimer();
        pending = null;
        setState({ status: 'saved', error: null, hasUnsavedChanges: false });
        return;
      }
      pending = { value };
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        void drain();
      }, delayMs);
      if (state.status !== 'saving') setState({ status: 'pending', hasUnsavedChanges: true });
      else if (!state.hasUnsavedChanges) setState({ hasUnsavedChanges: true });
    },

    async flush() {
      clearTimer();
      if (running !== null) await running;
      if (pending !== null && !disposed) await drain();
      return state;
    },

    cancel() {
      clearTimer();
      pending = null;
      if (running === null)
        setState({ status: settledStatus(), error: null, hasUnsavedChanges: false });
    },

    dispose() {
      this.cancel();
      disposed = true;
      listeners.clear();
    },

    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
