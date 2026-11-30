import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { installFakeAppState } from '../../testing/fakeAppState';
import {
  checkPermission,
  type NativePermissionResponse,
  normalizePermission,
  openAppSettings,
  type PermissionAdapter,
  type PermissionDefinition,
  requestPermission,
  usePermission,
} from '../permissions';

const rationale = { title: 'Camera', message: 'Needed to scan documents.' };

function fakeAdapter(initial: NativePermissionResponse, afterRequest?: NativePermissionResponse) {
  let state = initial;
  const adapter = {
    check: jest.fn(async () => state),
    request: jest.fn(async () => {
      state = afterRequest ?? state;
      return state;
    }),
    set(next: NativePermissionResponse) {
      state = next;
    },
  };
  return adapter satisfies PermissionAdapter;
}

function camera(adapter: PermissionAdapter | null): PermissionDefinition {
  return { kind: 'camera', rationale, adapter };
}

describe('normalizePermission', () => {
  it('distinguishes denied from blocked', () => {
    expect(normalizePermission('camera', { status: 'granted', canAskAgain: true }).status).toBe(
      'granted',
    );
    expect(
      normalizePermission('camera', { status: 'undetermined', canAskAgain: true }).status,
    ).toBe('undetermined');
    expect(normalizePermission('camera', { status: 'denied', canAskAgain: true }).status).toBe(
      'denied',
    );
    expect(normalizePermission('camera', { status: 'denied', canAskAgain: false })).toEqual({
      kind: 'camera',
      status: 'blocked',
      canAskAgain: false,
    });
  });
});

describe('checkPermission and requestPermission', () => {
  it('reports unavailable when the platform has no adapter', async () => {
    await expect(checkPermission(camera(null))).resolves.toEqual({
      ok: true,
      value: { kind: 'camera', status: 'unavailable', canAskAgain: false },
    });
    await expect(requestPermission(camera(null))).resolves.toMatchObject({
      value: { status: 'unavailable' },
    });
  });

  it('checks without prompting', async () => {
    const adapter = fakeAdapter({ status: 'undetermined', canAskAgain: true });
    await checkPermission(camera(adapter));
    expect(adapter.request).not.toHaveBeenCalled();
  });

  it('prompts when undetermined and returns the new status', async () => {
    const adapter = fakeAdapter(
      { status: 'undetermined', canAskAgain: true },
      { status: 'granted', canAskAgain: true },
    );
    await expect(requestPermission(camera(adapter))).resolves.toMatchObject({
      value: { status: 'granted' },
    });
    expect(adapter.request).toHaveBeenCalledTimes(1);
  });

  it('does not prompt when already granted or blocked', async () => {
    const granted = fakeAdapter({ status: 'granted', canAskAgain: true });
    const blocked = fakeAdapter({ status: 'denied', canAskAgain: false });
    await requestPermission(camera(granted));
    await expect(requestPermission(camera(blocked))).resolves.toMatchObject({
      value: { status: 'blocked' },
    });
    expect(granted.request).not.toHaveBeenCalled();
    expect(blocked.request).not.toHaveBeenCalled();
  });

  it('returns adapter failures as errors instead of throwing', async () => {
    const adapter: PermissionAdapter = {
      check: () => Promise.reject(new Error('Permission not declared in manifest')),
      request: jest.fn(),
    };
    const result = await checkPermission(camera(adapter));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toBe('Permission not declared in manifest');
  });

  it('opens the system settings page', async () => {
    const spy = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await openAppSettings();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('usePermission', () => {
  let appState: ReturnType<typeof installFakeAppState>;

  beforeEach(() => {
    appState = installFakeAppState('active');
  });

  afterEach(() => appState.restore());

  it('checks on mount, requests on demand, and rechecks on foreground', async () => {
    const adapter = fakeAdapter(
      { status: 'undetermined', canAskAgain: true },
      { status: 'denied', canAskAgain: true },
    );
    const definition = camera(adapter);
    const { result } = await renderHook(() => usePermission(definition));

    await waitFor(() => expect(result.current.result?.status).toBe('undetermined'));
    expect(result.current.loading).toBe(false);
    expect(adapter.request).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.request();
    });
    expect(result.current.result?.status).toBe('denied');

    // The user enables the permission in system settings and returns to the app.
    adapter.set({ status: 'granted', canAskAgain: true });
    await act(async () => {
      appState.emit('background');
      appState.emit('active');
    });
    await waitFor(() => expect(result.current.result?.status).toBe('granted'));
  });

  it('exposes errors from the adapter', async () => {
    const adapter: PermissionAdapter = {
      check: () => Promise.reject(new Error('native failure')),
      request: jest.fn(),
    };
    const definition = camera(adapter);
    const { result } = await renderHook(() => usePermission(definition));
    await waitFor(() => expect(result.current.error?.message).toBe('native failure'));
    expect(result.current.result).toBeNull();
  });
});
