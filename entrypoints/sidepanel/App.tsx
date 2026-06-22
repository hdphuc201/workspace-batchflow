import { Component, type ReactNode, useEffect, useState } from 'react';

import { sendCorePing } from '../../src/messaging/client';

export type PanelViewId =
  | 'collect'
  | 'process'
  | 'jobs'
  | 'results'
  | 'settings';

type PanelView = {
  id: PanelViewId;
  label: string;
  title: string;
  description: string;
  emptyTitle?: string;
  emptyBody?: string;
};

type EmptyStateProps = {
  title: string;
  body: string;
};

type LoadingSkeletonProps = {
  label?: string;
};

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  resetKey: number;
};

const PANEL_VIEWS: PanelView[] = [
  {
    id: 'collect',
    label: 'Collect',
    title: 'Collect browser tabs',
    description: 'This will be where Workspace BatchFlow scans browser tabs.',
    emptyTitle: 'No tabs collected yet',
    emptyBody: 'Tab scanning will be added in a later task.',
  },
  {
    id: 'process',
    label: 'Process',
    title: 'Choose files and actions',
    description: 'This will be where files and batch actions are selected.',
    emptyTitle: 'No files selected',
    emptyBody: 'File selection and actions are not connected yet.',
  },
  {
    id: 'jobs',
    label: 'Jobs',
    title: 'Jobs',
    description: 'Track current and past batch work here.',
    emptyTitle: 'No jobs yet',
    emptyBody: 'Jobs will appear after batch processing is implemented.',
  },
  {
    id: 'results',
    label: 'Results',
    title: 'Results',
    description: 'Review generated files and output links here.',
    emptyTitle: 'No results yet',
    emptyBody: 'Completed batch output will appear here.',
  },
  {
    id: 'settings',
    label: 'Settings',
    title: 'Settings',
    description: 'Extension settings will be added in a later task.',
    emptyTitle: 'Settings are not available yet',
    emptyBody:
      'Configuration options will be introduced as features are added.',
  },
];

const DEFAULT_VIEW_ID: PanelViewId = 'collect';

type RuntimeMessageClient = {
  sendMessage?: (message: unknown) => Promise<unknown> | unknown;
};

function getRuntimeMessageClient(): RuntimeMessageClient | undefined {
  const globalBrowser = globalThis as typeof globalThis & {
    browser?: { runtime?: RuntimeMessageClient };
  };

  return globalBrowser.browser?.runtime;
}

export function EmptyState({ title, body }: EmptyStateProps) {
  return (
    <section className="empty-state" aria-live="polite">
      <h3>{title}</h3>
      <p>{body}</p>
    </section>
  );
}

export function LoadingSkeleton({
  label = 'Loading content',
}: LoadingSkeletonProps) {
  return (
    <div className="loading-skeleton" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </div>
  );
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    resetKey: 0,
  };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  private retry = () => {
    this.setState((state) => ({
      hasError: false,
      resetKey: state.resetKey + 1,
    }));
  };

  private reload = () => {
    globalThis.location?.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-fallback" role="alert">
          <p className="eyebrow">Render error</p>
          <h1>Workspace BatchFlow could not render this view.</h1>
          <p>
            Try rendering again. If the problem continues, reload the extension
            panel.
          </p>
          <div className="error-actions">
            <button type="button" onClick={this.retry}>
              Try again
            </button>
            <button type="button" onClick={this.reload}>
              Reload panel
            </button>
          </div>
        </main>
      );
    }

    return <div key={this.state.resetKey}>{this.props.children}</div>;
  }
}

function Navigation({
  activeViewId,
  onViewChange,
}: {
  activeViewId: PanelViewId;
  onViewChange: (viewId: PanelViewId) => void;
}) {
  return (
    <nav className="panel-nav" aria-label="Workspace BatchFlow sections">
      {PANEL_VIEWS.map((view) => (
        <button
          key={view.id}
          type="button"
          className="panel-nav__item"
          aria-current={activeViewId === view.id ? 'page' : undefined}
          onClick={() => onViewChange(view.id)}
        >
          {view.label}
        </button>
      ))}
    </nav>
  );
}

function ViewContent({ view }: { view: PanelView }) {
  return (
    <section className="view-panel" aria-labelledby={`${view.id}-heading`}>
      <div className="view-panel__header">
        <p className="eyebrow">Workspace BatchFlow</p>
        <h2 id={`${view.id}-heading`}>{view.title}</h2>
        <p>{view.description}</p>
      </div>

      <LoadingSkeleton label={`${view.label} preview loading placeholder`} />

      {view.emptyTitle && view.emptyBody ? (
        <EmptyState title={view.emptyTitle} body={view.emptyBody} />
      ) : null}
    </section>
  );
}

function SidePanelShell() {
  const [activeViewId, setActiveViewId] =
    useState<PanelViewId>(DEFAULT_VIEW_ID);
  const [backgroundStatus, setBackgroundStatus] = useState(
    'Checking background connection.',
  );
  const activeView =
    PANEL_VIEWS.find((view) => view.id === activeViewId) ?? PANEL_VIEWS[0];

  useEffect(() => {
    let active = true;

    async function checkBackgroundHealth() {
      const runtime = getRuntimeMessageClient();
      if (!runtime?.sendMessage) {
        if (active) {
          setBackgroundStatus('Background unavailable.');
        }
        return;
      }

      try {
        const response = await sendCorePing({
          sendMessage: runtime.sendMessage,
        });

        if (active) {
          setBackgroundStatus(
            `Background connected. v${response.payload.version}`,
          );
        }
      } catch {
        if (active) {
          setBackgroundStatus('Background unavailable.');
        }
      }
    }

    void checkBackgroundHealth();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="side-panel-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Chrome extension</p>
          <h1>Workspace BatchFlow</h1>
        </div>
        <p className="app-version" aria-label="Application version">
          v0.0.0
        </p>
      </header>

      <Navigation activeViewId={activeViewId} onViewChange={setActiveViewId} />

      <main className="app-main">
        <ViewContent view={activeView} />
      </main>

      <footer className="app-status" aria-label="Application status">
        Foundation shell only. Product workflows are not connected yet.{' '}
        {backgroundStatus}
      </footer>
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <SidePanelShell />
    </ErrorBoundary>
  );
}

export default App;
