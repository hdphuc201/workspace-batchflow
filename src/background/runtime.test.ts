import { describe, expect, it, vi } from 'vitest';
import {
  createBackgroundListeners,
  registerBackgroundListeners,
} from './runtime';
import type {
  Logger,
  OnInstalledDetails,
  RuntimeApi,
  SidePanelApi,
} from './types';

function createEventSpy<Listener extends (...args: never[]) => unknown>() {
  const listeners: Listener[] = [];
  return {
    event: {
      addListener(listener: Listener) {
        listeners.push(listener);
      },
    },
    listeners,
  };
}

function createLoggerSpy(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createBindings() {
  const installed = createEventSpy<(details: OnInstalledDetails) => void>();
  const startup = createEventSpy<() => void>();
  const message =
    createEventSpy<
      (
        message: { type?: unknown },
        sender: unknown,
        sendResponse: (
          response: { status: 'ok'; version: string } | undefined,
        ) => void,
      ) => void
    >();

  const runtime: RuntimeApi = {
    getManifest: () => ({ version: '0.0.0' }),
    onInstalled: installed.event,
    onStartup: startup.event,
    onMessage: message.event,
  };

  const sidePanel: SidePanelApi = {
    setOptions: vi.fn(),
  };

  return {
    runtime,
    sidePanel,
    logger: createLoggerSpy(),
    installed,
    startup,
    message,
  };
}

describe('background runtime', () => {
  it('registers top-level listeners for install, startup, and messages', () => {
    const bindings = createBindings();
    registerBackgroundListeners(bindings);

    expect(bindings.installed.listeners).toHaveLength(1);
    expect(bindings.startup.listeners).toHaveLength(1);
    expect(bindings.message.listeners).toHaveLength(1);
  });

  it('handles install and update events', () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);

    listeners.onInstalled({ reason: 'install' });
    listeners.onInstalled({ reason: 'update', previousVersion: '0.0.0' });

    expect(bindings.logger.info).toHaveBeenCalledWith('Extension installed.', {
      reason: 'install',
      version: '0.0.0',
    });
    expect(bindings.logger.info).toHaveBeenCalledWith('Extension updated.', {
      reason: 'update',
      version: '0.0.0',
      previousVersion: '0.0.0',
    });
    expect(bindings.sidePanel.setOptions).toHaveBeenCalledWith({
      enabled: true,
      path: 'sidepanel.html',
    });
  });

  it('handles startup without throwing', () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);

    expect(() => listeners.onStartup()).not.toThrow();
    expect(bindings.logger.info).toHaveBeenCalledWith(
      'Background startup event handled.',
      {
        version: '0.0.0',
      },
    );
  });

  it('returns a health response for a supported ping message', () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);
    const sendResponse = vi.fn();

    listeners.onMessage({ type: 'core/ping' }, {}, sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({
      status: 'ok',
      version: '0.0.0',
    });
  });

  it('ignores unsupported messages', () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);
    const sendResponse = vi.fn();

    listeners.onMessage({ type: 'core/unknown' }, {}, sendResponse);

    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('safe-logs listener failures without throwing', () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners({
      ...bindings,
      sidePanel: {
        setOptions() {
          throw new Error('Side panel unavailable');
        },
      },
    });

    expect(() => listeners.onInstalled({ reason: 'install' })).not.toThrow();
    expect(bindings.logger.warn).toHaveBeenCalledWith(
      'Failed to configure side panel options.',
      expect.objectContaining({
        message: 'Side panel unavailable',
      }),
    );
  });

  it('safe-logs async side panel failures without unhandled rejection', async () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners({
      ...bindings,
      sidePanel: {
        setOptions() {
          return Promise.reject(new Error('Async side panel unavailable'));
        },
      },
    });

    expect(() => listeners.onInstalled({ reason: 'install' })).not.toThrow();
    await Promise.resolve();

    expect(bindings.logger.warn).toHaveBeenCalledWith(
      'Failed to configure side panel options.',
      expect.objectContaining({
        message: 'Async side panel unavailable',
      }),
    );
  });
});
