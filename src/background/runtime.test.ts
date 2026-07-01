import { describe, expect, it, vi } from 'vitest';

import {
  createBackgroundListeners,
  registerBackgroundListeners,
} from './runtime';
import type {
  BackgroundAuthDependencies,
  Logger,
  OnInstalledDetails,
  RuntimeApi,
  SidePanelApi,
  TabsApi,
  WindowsApi,
} from './types';

function createEventSpy<Listener extends (...args: never[]) => unknown>() {
  const listeners: Listener[] = [];
  return {
    event: {
      addListener(listener: Listener) {
        listeners.push(listener);
      },
      removeListener(listener: Listener) {
        const index = listeners.indexOf(listener);
        if (index >= 0) {
          listeners.splice(index, 1);
        }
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
        message: unknown,
        sender: unknown,
        sendResponse: (response: unknown) => void,
      ) => boolean | void
    >();

  const runtime: RuntimeApi = {
    getManifest: () => ({ version: '0.0.0' }),
    id: 'ext-123',
    onInstalled: installed.event,
    onStartup: startup.event,
    onMessage: message.event,
  };

  const sidePanel: SidePanelApi = {
    setOptions: vi.fn(),
  };
  const tabs: TabsApi = {
    query: vi.fn(async () => []),
    get: vi.fn(async () => ({
      id: 1,
      windowId: 1,
      index: 0,
      title: 'Tab',
    })),
  };
  const windows: WindowsApi = {
    getAll: vi.fn(async () => []),
  };

  return {
    authConfig: {
      clientId: 'test-client.apps.googleusercontent.com',
      scopes: ['https://www.googleapis.com/auth/drive.file'],
      source: 'development',
    } satisfies BackgroundAuthDependencies['authConfig'],
    identity: {
      getAuthToken: vi.fn(async () => ({
        token: 'cached-token',
        grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
      })),
      removeCachedAuthToken: vi.fn(async () => undefined),
      clearAllCachedAuthTokens: vi.fn(async () => undefined),
    },
    runtime,
    sidePanel,
    tabs,
    windows,
    logger: createLoggerSpy(),
    installed,
    startup,
    message,
  };
}

describe('background runtime', () => {
  it('registers top-level listeners for install, startup, and messages', () => {
    const bindings = createBindings();
    const registration = registerBackgroundListeners(bindings);

    expect(bindings.installed.listeners).toHaveLength(1);
    expect(bindings.startup.listeners).toHaveLength(1);
    expect(bindings.message.listeners).toHaveLength(1);
    expect(registration.listeners).toBeDefined();
  });

  it('cleans up registered listeners', () => {
    const bindings = createBindings();
    const registration = registerBackgroundListeners(bindings);

    registration.dispose();

    expect(bindings.installed.listeners).toHaveLength(0);
    expect(bindings.startup.listeners).toHaveLength(0);
    expect(bindings.message.listeners).toHaveLength(0);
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

  it('routes supported ping messages asynchronously', async () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);
    const sendResponse = vi.fn();

    expect(
      listeners.onMessage(
        { requestId: 'request-1', type: 'core/ping', payload: {} },
        {},
        sendResponse,
      ),
    ).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(sendResponse).toHaveBeenCalledWith({
      requestId: 'request-1',
      ok: true,
      type: 'core/ping',
      payload: {
        status: 'ok',
        version: '0.0.0',
      },
    });
  });

  it('routes auth status messages asynchronously', async () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);
    const sendResponse = vi.fn();

    listeners.onMessage(
      { requestId: 'request-3', type: 'auth/status', payload: {} },
      {},
      sendResponse,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sendResponse).toHaveBeenCalledWith({
      requestId: 'request-3',
      ok: true,
      type: 'auth/status',
      payload: {
        configured: true,
        status: 'connected',
        scopes: ['https://www.googleapis.com/auth/drive.file'],
        grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
        canConnect: false,
        canDisconnect: true,
        canRetry: false,
        error: null,
      },
    });
  });

  it('returns a not-configured picker bridge response when bridge config is missing', async () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);
    const sendResponse = vi.fn();

    listeners.onMessage(
      { requestId: 'request-4', type: 'picker/select-files', payload: {} },
      {},
      sendResponse,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sendResponse).toHaveBeenCalledWith({
      requestId: 'request-4',
      ok: false,
      error: {
        code: 'OAUTH_NOT_CONFIGURED',
        message: 'Picker bridge is not configured for this build.',
      },
    });
  });

  it('returns unsupported message responses instead of ignoring them', async () => {
    const bindings = createBindings();
    const listeners = createBackgroundListeners(bindings);
    const sendResponse = vi.fn();

    listeners.onMessage(
      { requestId: 'request-2', type: 'core/unknown', payload: {} },
      {},
      sendResponse,
    );
    await Promise.resolve();

    expect(sendResponse).toHaveBeenCalledWith({
      requestId: 'request-2',
      ok: false,
      error: {
        code: 'UNSUPPORTED_MESSAGE',
        message: 'Unsupported runtime message.',
      },
    });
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
