import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App, { EmptyState, ErrorBoundary } from './App';

function ThrowingView({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Test render failure');
  }

  return <p>Recovered view</p>;
}

describe('side panel App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (
      globalThis as typeof globalThis & {
        browser?: unknown;
      }
    ).browser;
  });

  it('renders the application shell', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Workspace BatchFlow' }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('Workspace BatchFlow sections'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Application status')).toBeInTheDocument();
  });

  it('renders all navigation items with accessible names', () => {
    render(<App />);

    for (const label of ['Collect', 'Process', 'Jobs', 'Results', 'Settings']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('uses Collect as the default active navigation item', () => {
    render(<App />);

    expect(screen.getByRole('button', { name: 'Collect' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByRole('heading', { name: 'Collect browser tabs' }),
    ).toBeInTheDocument();
  });

  it('changes placeholder content when navigation is clicked', async () => {
    render(<App />);

    await userEvent.click(screen.getByRole('button', { name: 'Process' }));
    expect(
      screen.getByRole('heading', { name: 'Choose files and actions' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Jobs' }));
    expect(screen.getByRole('heading', { name: 'Jobs' })).toBeInTheDocument();
    expect(screen.getByText('No jobs yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByText('No results yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      screen.getByText('Settings are not available yet'),
    ).toBeInTheDocument();
  });

  it('renders the reusable empty state', () => {
    render(<EmptyState title="Nothing here" body="Add content later." />);

    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.getByText('Add content later.')).toBeInTheDocument();
  });

  it('reports background connectivity through the messaging foundation', async () => {
    (
      globalThis as typeof globalThis & {
        browser?: {
          runtime?: {
            sendMessage?: (message: {
              requestId: string;
              type: string;
              payload: object;
            }) => Promise<unknown>;
          };
        };
      }
    ).browser = {
      runtime: {
        sendMessage: vi.fn((message) =>
          Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'core/ping',
            payload: {
              status: 'ok',
              version: '0.0.0',
            },
          }),
        ),
      },
    };

    render(<App />);

    expect(
      await screen.findByText(/Background connected\. v0\.0\.0/),
    ).toBeInTheDocument();
  });

  it('renders an error fallback without exposing a stack trace and retries', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { rerender } = render(
      <ErrorBoundary>
        <ThrowingView shouldThrow />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Workspace BatchFlow could not render this view.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Error:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/at ThrowingView/)).not.toBeInTheDocument();

    rerender(
      <ErrorBoundary>
        <ThrowingView shouldThrow={false} />
      </ErrorBoundary>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('Recovered view')).toBeInTheDocument();
  });
});
