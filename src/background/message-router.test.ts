import { describe, expect, it, vi } from 'vitest';

import { MessageRequestError } from '../messaging/contracts';

import { createBackgroundMessageRouter } from './message-router';
import type { Logger, RuntimeApi } from './types';

function createLoggerSpy(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createRuntime(): Pick<RuntimeApi, 'getManifest'> {
  return {
    getManifest: () => ({ version: '0.0.0' }),
  };
}

describe('background message router', () => {
  it('returns a health response for valid ping messages', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
    });

    await expect(
      router({
        requestId: 'request-1',
        type: 'core/ping',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-1',
      ok: true,
      type: 'core/ping',
      payload: {
        status: 'ok',
        version: '0.0.0',
      },
    });
  });

  it('returns invalid payload errors for malformed messages', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
    });

    await expect(
      router({
        requestId: 'request-2',
        type: 'core/ping',
        payload: {
          unexpected: true,
        },
      }),
    ).resolves.toEqual({
      requestId: 'request-2',
      ok: false,
      error: {
        code: 'INVALID_PAYLOAD',
        message: 'Invalid runtime message payload.',
      },
    });
  });

  it('returns unsupported message errors for unknown message types', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
    });

    await expect(
      router({
        requestId: 'request-3',
        type: 'core/unknown',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-3',
      ok: false,
      error: {
        code: 'UNSUPPORTED_MESSAGE',
        message: 'Unsupported runtime message.',
      },
    });
  });

  it('routes collector tab scan messages through the scan handler', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
      handlers: {
        'collector/scan-tabs': async (request) => ({
          scope: request.payload,
          scannedAt: '2026-06-22T21:00:00.000Z',
          tabs: [
            {
              tabId: 1,
              windowId: 10,
              windowIndex: 0,
              tabIndex: 0,
              browserOrder: 1,
              title: 'Workspace doc',
              url: 'https://docs.google.com/document/d/doc-1/edit',
              groupId: null,
              pinned: false,
              active: true,
              highlighted: true,
              status: 'complete',
              isChromeInternal: false,
              isExtensionPage: false,
            },
          ],
          metadata: {
            currentWindowId: 10,
            activeTabId: 1,
            currentGroupId: null,
            windowCount: 1,
            unsupportedWindowIds: [],
          },
        }),
      },
    });

    await expect(
      router({
        requestId: 'request-6',
        type: 'collector/scan-tabs',
        payload: {
          scope: 'current-window',
        },
      }),
    ).resolves.toEqual({
      requestId: 'request-6',
      ok: true,
      type: 'collector/scan-tabs',
      payload: {
        scope: {
          scope: 'current-window',
        },
        scannedAt: '2026-06-22T21:00:00.000Z',
        tabs: [
          {
            tabId: 1,
            windowId: 10,
            windowIndex: 0,
            tabIndex: 0,
            browserOrder: 1,
            title: 'Workspace doc',
            url: 'https://docs.google.com/document/d/doc-1/edit',
            groupId: null,
            pinned: false,
            active: true,
            highlighted: true,
            status: 'complete',
            isChromeInternal: false,
            isExtensionPage: false,
          },
        ],
        metadata: {
          currentWindowId: 10,
          activeTabId: 1,
          currentGroupId: null,
          windowCount: 1,
          unsupportedWindowIds: [],
        },
      },
    });
  });

  it('serializes collector scan failures without leaking raw API errors', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
      handlers: {
        'collector/scan-tabs': () => {
          throw new MessageRequestError(
            'INTERNAL_ERROR',
            'tabs permission denied',
          );
        },
      },
    });

    await expect(
      router({
        requestId: 'request-7',
        type: 'collector/scan-tabs',
        payload: {
          scope: 'current-window',
        },
      }),
    ).resolves.toEqual({
      requestId: 'request-7',
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'tabs permission denied',
      },
    });

    expect(logger.error).toHaveBeenCalledWith(
      'Background message handler failed.',
      expect.objectContaining({
        message: 'tabs permission denied',
      }),
    );
  });

  it('serializes thrown handler errors without exposing secrets or stacks', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
      handlers: {
        'core/ping': () => {
          throw new Error('authorization token leaked');
        },
      },
    });

    await expect(
      router({
        requestId: 'request-4',
        type: 'core/ping',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-4',
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Request failed.',
      },
    });

    expect(logger.error).toHaveBeenCalledWith(
      'Background message handler failed.',
      expect.objectContaining({
        message: 'authorization token leaked',
      }),
    );
  });

  it('serializes rejected handlers without exposing raw stack traces', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
      handlers: {
        'core/ping': () =>
          Promise.reject(
            new MessageRequestError(
              'INTERNAL_ERROR',
              'apiKey should never leave the worker',
            ),
          ),
      },
    });

    const response = await router({
      requestId: 'request-5',
      type: 'core/ping',
      payload: {},
    });

    expect(response).toEqual({
      requestId: 'request-5',
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Request failed.',
      },
    });
    expect(JSON.stringify(response)).not.toContain('stack');
    expect(JSON.stringify(response)).not.toContain('apiKey');
  });
});
