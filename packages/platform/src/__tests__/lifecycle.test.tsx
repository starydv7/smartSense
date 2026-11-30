import { act, renderHook } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';

import { installFakeAppState } from '../../testing/fakeAppState';
import {
  getAppLifecycleState,
  subscribeToAppState,
  useAppLifecycle,
  useAppLifecycleState,
} from '../lifecycle';

let appState: ReturnType<typeof installFakeAppState>;

beforeEach(() => {
  appState = installFakeAppState('active');
});

afterEach(() => appState.restore());

describe('app state subscriptions', () => {
  it('reads and normalizes the current state', () => {
    expect(getAppLifecycleState()).toBe('active');
    appState.setCurrent('weird' as AppStateStatus);
    expect(getAppLifecycleState()).toBe('unknown');
  });

  it('removes the native listener on unsubscribe', () => {
    const seen: string[] = [];
    const unsubscribe = subscribeToAppState((state) => seen.push(state));
    appState.emit('background');
    unsubscribe();
    expect(appState.listeners.size).toBe(0);
    appState.emit('active');
    expect(seen).toEqual(['background']);
  });
});

describe('useAppLifecycleState', () => {
  it('re-renders on state changes', async () => {
    const { result } = await renderHook(() => useAppLifecycleState());
    expect(result.current).toBe('active');
    await act(() => appState.emit('background'));
    expect(result.current).toBe('background');
  });
});

describe('useAppLifecycle', () => {
  it('fires foreground and background handlers on transitions', async () => {
    const onForeground = jest.fn();
    const onBackground = jest.fn();
    const onChange = jest.fn();
    const { unmount } = await renderHook(() =>
      useAppLifecycle({ onForeground, onBackground, onChange }),
    );

    await act(() => appState.emit('inactive'));
    await act(() => appState.emit('background'));
    await act(() => appState.emit('background'));
    await act(() => appState.emit('active'));

    expect(onChange.mock.calls).toEqual([
      ['inactive', 'active'],
      ['background', 'inactive'],
      ['active', 'background'],
    ]);
    expect(onBackground).toHaveBeenCalledTimes(1);
    expect(onForeground).toHaveBeenCalledTimes(1);

    await unmount();
    expect(appState.listeners.size).toBe(0);
  });

  it('keeps one subscription across re-renders with new handlers', async () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = await renderHook(
      ({ handler }: { handler: () => void }) => useAppLifecycle({ onBackground: handler }),
      { initialProps: { handler: first } },
    );
    await rerender({ handler: second });
    expect(appState.addEventListener).toHaveBeenCalledTimes(1);
    await act(() => appState.emit('background'));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
