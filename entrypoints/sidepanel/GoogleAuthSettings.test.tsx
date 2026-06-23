import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { AuthSnapshot } from '../../src/auth/model';
import type { RuntimeMessageClient } from '../../src/messaging/client';
import { GoogleAuthSettings } from './GoogleAuthSettings';

type MockRuntime = RuntimeMessageClient & {
  sendMessage: ReturnType<typeof vi.fn>;
};

function createSnapshot(overrides: Partial<AuthSnapshot> = {}): AuthSnapshot {
  return {
    configured: true,
    status: 'disconnected',
    scopes: ['https://www.googleapis.com/auth/drive.file'],
    grantedScopes: [],
    canConnect: true,
    canDisconnect: false,
    canRetry: true,
    error: null,
    ...overrides,
  };
}

function createRuntime(options?: {
  status?: AuthSnapshot;
  connect?: AuthSnapshot | Error;
  disconnect?: AuthSnapshot | Error;
  retry?: AuthSnapshot | Error;
}): MockRuntime {
  return {
    sendMessage: vi.fn((rawMessage: unknown) => {
      const message = rawMessage as { requestId: string; type: string };
      if (message.type === 'auth/status') {
        return Promise.resolve({
          requestId: message.requestId,
          ok: true,
          type: 'auth/status',
          payload: options?.status ?? createSnapshot(),
        });
      }

      if (message.type === 'auth/connect') {
        if (options?.connect instanceof Error) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'AUTH_CANCELLED',
              message: options.connect.message,
            },
          });
        }

        return Promise.resolve({
          requestId: message.requestId,
          ok: true,
          type: 'auth/connect',
          payload:
            options?.connect ??
            createSnapshot({
              canConnect: false,
              canDisconnect: true,
              canRetry: false,
              grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
              status: 'connected',
            }),
        });
      }

      if (message.type === 'auth/disconnect') {
        if (options?.disconnect instanceof Error) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: false,
            error: {
              code: 'NETWORK_ERROR',
              message: options.disconnect.message,
            },
          });
        }

        return Promise.resolve({
          requestId: message.requestId,
          ok: true,
          type: 'auth/disconnect',
          payload: options?.disconnect ?? createSnapshot(),
        });
      }

      if (options?.retry instanceof Error) {
        return Promise.resolve({
          requestId: message.requestId,
          ok: false,
          error: {
            code: 'TOKEN_EXPIRED',
            message: options.retry.message,
          },
        });
      }

      return Promise.resolve({
        requestId: message.requestId,
        ok: true,
        type: 'auth/retry',
        payload:
          options?.retry ??
          createSnapshot({
            canConnect: false,
            canDisconnect: true,
            canRetry: false,
            grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
            status: 'connected',
          }),
      });
    }),
  };
}

describe('GoogleAuthSettings', () => {
  it('renders the disconnected state', async () => {
    render(<GoogleAuthSettings runtime={createRuntime()} />);

    expect(
      await screen.findByText('Google is not connected.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Connect Google' }),
    ).toBeEnabled();
  });

  it('renders the not configured state', async () => {
    render(
      <GoogleAuthSettings
        runtime={createRuntime({
          status: createSnapshot({
            configured: false,
            status: 'not-configured',
            canConnect: false,
            canRetry: false,
          }),
        })}
      />,
    );

    expect(
      await screen.findByText('Google OAuth is not configured for this build.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Connect Google' }),
    ).toBeDisabled();
  });

  it('connects successfully', async () => {
    const runtime = createRuntime();
    render(<GoogleAuthSettings runtime={runtime} />);

    await screen.findByText('Google is not connected.');
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect Google' }),
    );

    expect(await screen.findByText('Google is connected.')).toBeInTheDocument();
    expect(JSON.stringify(runtime.sendMessage.mock.calls)).not.toContain(
      'fixture-token',
    );
  });

  it('renders cancelled consent safely', async () => {
    render(
      <GoogleAuthSettings
        runtime={createRuntime({
          connect: new Error('Google authorization was cancelled.'),
        })}
      />,
    );

    await screen.findByText('Google is not connected.');
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect Google' }),
    );

    expect(
      await screen.findByText('Google connection was cancelled.'),
    ).toBeInTheDocument();
  });

  it('renders permission denied safely', async () => {
    const runtime = createRuntime();
    runtime.sendMessage = vi.fn((rawMessage: unknown) => {
      const message = rawMessage as { requestId: string; type: string };
      if (message.type === 'auth/status') {
        return Promise.resolve({
          requestId: message.requestId,
          ok: true,
          type: 'auth/status',
          payload: createSnapshot(),
        });
      }

      return Promise.resolve({
        requestId: message.requestId,
        ok: false,
        error: {
          code: 'AUTH_DENIED',
          message: 'Google authorization was denied.',
        },
      });
    });

    render(<GoogleAuthSettings runtime={runtime} />);
    await screen.findByText('Google is not connected.');
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect Google' }),
    );

    expect(
      await screen.findByText('Google access was denied.'),
    ).toBeInTheDocument();
  });

  it('renders network errors safely', async () => {
    const runtime: MockRuntime = {
      sendMessage: vi.fn((rawMessage: unknown) => {
        const message = rawMessage as { requestId: string; type: string };
        if (message.type === 'auth/status') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'auth/status',
            payload: createSnapshot(),
          });
        }

        return Promise.reject(new Error('Network request failed.'));
      }),
    };

    render(<GoogleAuthSettings runtime={runtime} />);
    await screen.findByText('Google is not connected.');
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect Google' }),
    );

    expect(
      await screen.findByText(
        'Google connection could not be completed because of a network error.',
      ),
    ).toBeInTheDocument();
  });

  it('retries after a token-expired state', async () => {
    render(
      <GoogleAuthSettings
        runtime={createRuntime({
          retry: createSnapshot({
            canConnect: false,
            canDisconnect: true,
            canRetry: false,
            grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
            status: 'connected',
          }),
          status: createSnapshot(),
        })}
      />,
    );

    await screen.findByText('Google is not connected.');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Google is connected.')).toBeInTheDocument();
  });

  it('disconnects successfully', async () => {
    render(
      <GoogleAuthSettings
        runtime={createRuntime({
          status: createSnapshot({
            canConnect: false,
            canDisconnect: true,
            canRetry: false,
            grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
            status: 'connected',
          }),
        })}
      />,
    );

    await screen.findByText('Google is connected.');
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));

    expect(
      await screen.findByText('Google is not connected.'),
    ).toBeInTheDocument();
  });

  it('re-resolves connected status on reload', async () => {
    const runtime = createRuntime({
      status: createSnapshot({
        canConnect: false,
        canDisconnect: true,
        canRetry: false,
        grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
        status: 'connected',
      }),
    });

    const { unmount } = render(<GoogleAuthSettings runtime={runtime} />);
    expect(await screen.findByText('Google is connected.')).toBeInTheDocument();

    unmount();
    render(<GoogleAuthSettings runtime={runtime} />);

    expect(await screen.findByText('Google is connected.')).toBeInTheDocument();
  });

  it('announces status accessibly and never renders a token', async () => {
    render(<GoogleAuthSettings runtime={createRuntime()} />);

    expect(
      await screen.findByRole('status', { name: 'Google connection status' }),
    ).toHaveTextContent('Google is not connected.');
    expect(screen.queryByText('fixture-token')).not.toBeInTheDocument();
  });

  it('prevents duplicate connect requests', async () => {
    let resolveConnect: ((value: unknown) => void) | undefined;
    const runtime: MockRuntime = {
      sendMessage: vi.fn((rawMessage: unknown) => {
        const message = rawMessage as { requestId: string; type: string };
        if (message.type === 'auth/status') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'auth/status',
            payload: createSnapshot(),
          });
        }

        return new Promise((resolve) => {
          resolveConnect = resolve;
        });
      }),
    };

    render(<GoogleAuthSettings runtime={runtime} />);
    await screen.findByText('Google is not connected.');

    const button = screen.getByRole('button', { name: 'Connect Google' });
    await userEvent.dblClick(button);
    resolveConnect?.({
      requestId: 'request-final',
      ok: true,
      type: 'auth/connect',
      payload: createSnapshot({
        canConnect: false,
        canDisconnect: true,
        canRetry: false,
        grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
        status: 'connected',
      }),
    });

    expect(runtime.sendMessage).toHaveBeenCalledTimes(2);
  });
});
