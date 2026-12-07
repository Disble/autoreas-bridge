import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installWailsEvents, installWailsHost } from '../../test/wails-host.test-support';

describe('wails-bindings.helpers', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves immediately when the host is already ready', async () => {
    const { waitForBindings } = await import('../wails-bindings.helpers');
    const isReady = vi.fn().mockReturnValue(true);

    await expect(waitForBindings(isReady)).resolves.toBe(true);

    expect(isReady).toHaveBeenCalledTimes(1);
  });

  it('polls until a delayed host becomes ready', async () => {
    const { WAILS_BINDINGS_POLL_MS, waitForBindings } = await import('../wails-bindings.helpers');
    const isReady = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValue(true);

    const resultPromise = waitForBindings(isReady);

    await vi.advanceTimersByTimeAsync(WAILS_BINDINGS_POLL_MS * 2);

    await expect(resultPromise).resolves.toBe(true);
    expect(isReady).toHaveBeenCalledTimes(3);
  });

  it('resolves false when the host never becomes ready before timeout', async () => {
    const { WAILS_BINDINGS_TIMEOUT_MS, waitForBindings } = await import('../wails-bindings.helpers');

    const resultPromise = waitForBindings(() => false);

    await vi.advanceTimersByTimeAsync(WAILS_BINDINGS_TIMEOUT_MS);

    await expect(resultPromise).resolves.toBe(false);
  });

  it('invokes a binding when the host is present and otherwise returns its source-specific fallback', async () => {
    const { WAILS_BINDINGS_TIMEOUT_MS, invokeGoBinding } = await import('../wails-bindings.helpers');
    const invoke = vi.fn().mockResolvedValue('runtime value');
    const fallback = vi.fn().mockReturnValue('fallback value');

    installWailsHost();

    await expect(invokeGoBinding(invoke, fallback)).resolves.toBe('runtime value');
    expect(fallback).not.toHaveBeenCalled();

    Reflect.deleteProperty(window, '_wails');
    invoke.mockClear();

    const unavailableResult = invokeGoBinding(invoke, fallback);
    await vi.advanceTimersByTimeAsync(WAILS_BINDINGS_TIMEOUT_MS);

    await expect(unavailableResult).resolves.toBe('fallback value');
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('treats the empty global the runtime package creates as no host', async () => {
    const { WAILS_BINDINGS_TIMEOUT_MS, invokeGoBinding } = await import('../wails-bindings.helpers');
    const invoke = vi.fn().mockResolvedValue('runtime value');
    const fallback = vi.fn().mockReturnValue('fallback value');
    (window as unknown as { _wails: object })._wails = {};

    const result = invokeGoBinding(invoke, fallback);
    await vi.advanceTimersByTimeAsync(WAILS_BINDINGS_TIMEOUT_MS);

    await expect(result).resolves.toBe('fallback value');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('delivers only the payload of a runtime event and returns its unsubscribe', async () => {
    const { onWailsEvent } = await import('../wails-bindings.helpers');
    const handlers = new Map<string, (payload: unknown) => void>();
    const released: string[] = [];
    installWailsEvents((eventName, listener) => {
      handlers.set(eventName, listener);
      return () => released.push(eventName);
    });
    const listener = vi.fn();

    const unsubscribe = onWailsEvent('anime.changed', listener);
    handlers.get('anime.changed')?.({ id: 'a-1' });

    expect(listener).toHaveBeenCalledExactlyOnceWith({ id: 'a-1' });
    unsubscribe();
    expect(released).toEqual(['anime.changed']);
  });

  it('shares one runtime attachment and releases it after the last subscriber', async () => {
    const { WAILS_BINDINGS_POLL_MS, WAILS_BINDINGS_TIMEOUT_MS, createRuntimeSubscription } = await import('../wails-bindings.helpers');
    const runtimeUnsubscribe = vi.fn();
    const attachRuntime = vi.fn().mockReturnValue(runtimeUnsubscribe);
    const subscription = createRuntimeSubscription(attachRuntime);
    const firstListener = vi.fn();
    const secondListener = vi.fn();

    const unsubscribeFirst = subscription.subscribe(firstListener);
    const unsubscribeSecond = subscription.subscribe(secondListener);

    await vi.advanceTimersByTimeAsync(WAILS_BINDINGS_TIMEOUT_MS);

    expect(attachRuntime).toHaveBeenCalledTimes(0);

    installWailsHost();
    const unsubscribeThird = subscription.subscribe(vi.fn());

    await vi.advanceTimersByTimeAsync(WAILS_BINDINGS_POLL_MS);

    expect(attachRuntime).toHaveBeenCalledTimes(1);

    const emit = attachRuntime.mock.calls[0]?.[0] as (payload: string) => void;
    emit('updated');

    expect(firstListener).toHaveBeenCalledWith('updated');
    expect(secondListener).toHaveBeenCalledWith('updated');

    unsubscribeFirst();
    unsubscribeSecond();
    expect(runtimeUnsubscribe).not.toHaveBeenCalled();

    unsubscribeThird();
    expect(runtimeUnsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('createRuntimeEventSource', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shares one runtime listener per event name and releases it after the last subscriber', async () => {
    const { createRuntimeEventSource } = await import('../wails-bindings.helpers');
    const handlers = new Map<string, (payload: unknown) => void>();
    const released: string[] = [];
    const eventsOn = vi.fn((eventName: string, callback: (payload: unknown) => void) => {
      handlers.set(eventName, callback);
      return () => released.push(eventName);
    });
    installWailsEvents(eventsOn);
    const events = createRuntimeEventSource();
    const first = vi.fn();
    const second = vi.fn();
    const other = vi.fn();

    const unsubscribeFirst = events.subscribe('anime.changed', first);
    const unsubscribeSecond = events.subscribe('anime.changed', second);
    const unsubscribeOther = events.subscribe('episodes.changed', other);
    await vi.advanceTimersByTimeAsync(0);

    expect(eventsOn.mock.calls.map(([eventName]) => eventName)).toEqual(['anime.changed', 'episodes.changed']);
    handlers.get('anime.changed')?.({ id: 'a-1' });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();

    unsubscribeFirst();
    expect(released).toEqual([]);
    unsubscribeSecond();
    unsubscribeOther();
    expect(released).toEqual(['anime.changed', 'episodes.changed']);
  });

  it('narrowBinding resolves with the value of the call', async () => {
    const { narrowBinding } = await import('../wails-bindings.helpers');

    await expect(narrowBinding<string>(Promise.resolve('ok'))).resolves.toBe('ok');
  });

  it('narrowBinding rejects with the failure of the call', async () => {
    const { narrowBinding } = await import('../wails-bindings.helpers');

    await expect(narrowBinding<string>(Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  });

  it.each([
    ['an omitted map', undefined, undefined],
    ['an empty map', {}, {}],
    ['a map with an absent value', { a: '1', b: undefined }, { a: '1' }],
    ['a map whose values are all present', { a: '1', b: '' }, { a: '1', b: '' }],
  ])('toStringRecord reads %s', async (_name, input, expected) => {
    const { toStringRecord } = await import('../wails-bindings.helpers');

    expect(toStringRecord(input)).toEqual(expected);
  });
});
