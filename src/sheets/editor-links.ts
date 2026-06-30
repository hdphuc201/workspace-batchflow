export type SheetsEditorWorksheetLink = {
  gid: number;
  isHidden: boolean;
  title: string;
  webViewLink: string;
};

export type SheetsEditorWorksheetLinkCaptureError = {
  code: 'capture-failed' | 'editor-dom-unavailable';
  message: string;
};

export type SheetsEditorWorksheetLinkCaptureResult =
  | {
      error: null;
      ok: true;
      originalActiveSheetId: number | null;
      worksheets: SheetsEditorWorksheetLink[];
    }
  | {
      error: SheetsEditorWorksheetLinkCaptureError;
      ok: false;
      originalActiveSheetId: number | null;
      worksheets: [];
    };

type SheetsEditorLinkCaptureTab = {
  id?: number;
  url?: string | null;
};

type SheetsEditorLinkCaptureTabsApi = {
  query: (
    queryInfo: { url?: string },
  ) => Promise<SheetsEditorLinkCaptureTab[]> | SheetsEditorLinkCaptureTab[];
};

type SheetsEditorLinkCaptureScriptingApi = {
  executeScript: (options: {
    func: typeof captureSheetsWorksheetLinksFromEditor;
    target: { tabId: number };
  }) =>
    | Promise<Array<{ result?: SheetsEditorWorksheetLinkCaptureResult }>>
    | Array<{ result?: SheetsEditorWorksheetLinkCaptureResult }>;
};

function normalizeTitle(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function readSpreadsheetIdFromLocation(href: string) {
  try {
    const url = new URL(href);
    const parts = url.pathname.split('/').filter((segment) => segment.length > 0);
    const dIndex = parts.indexOf('d');
    return dIndex >= 0 && parts[dIndex + 1] ? parts[dIndex + 1] : null;
  } catch {
    return null;
  }
}

function readGidFromLocation(href: string) {
  try {
    const url = new URL(href);
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    const gid = hashParams.get('gid') ?? url.searchParams.get('gid');
    if (!gid) {
      return null;
    }

    const parsed = Number(gid);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  } catch {
    return null;
  }
}

function buildSheetWebViewLink(spreadsheetId: string, gid: number) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId,
  )}/edit#gid=${encodeURIComponent(String(gid))}`;
}

function getWorksheetTabs(document: Document) {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[role="tab"]'),
  ).filter((tab) => normalizeTitle(tab.textContent ?? '').length > 0);
}

function isActiveWorksheetTab(tab: HTMLElement) {
  return (
    tab.getAttribute('aria-selected') === 'true' ||
    tab.dataset.selected === 'true' ||
    tab.classList.contains('is-selected') ||
    tab.classList.contains('active')
  );
}

function isHiddenWorksheetTab(tab: HTMLElement) {
  return (
    tab.hidden ||
    tab.getAttribute('aria-hidden') === 'true' ||
    tab.dataset.hidden === 'true' ||
    tab.style.display === 'none'
  );
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 1500,
): Promise<boolean> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  return predicate();
}

export async function captureSheetsWorksheetLinksFromEditor(): Promise<SheetsEditorWorksheetLinkCaptureResult> {
  const tabs = getWorksheetTabs(document);
  const spreadsheetId = readSpreadsheetIdFromLocation(location.href);
  const originalActiveSheetId = readGidFromLocation(location.href);

  if (!tabs.length || !spreadsheetId) {
    return {
      error: {
        code: 'editor-dom-unavailable',
        message: 'Google Sheets editor tabs are unavailable.',
      },
      ok: false,
      originalActiveSheetId,
      worksheets: [],
    };
  }

  const originalTab = tabs.find((tab) => isActiveWorksheetTab(tab)) ?? tabs[0];
  if (!originalTab) {
    return {
      error: {
        code: 'editor-dom-unavailable',
        message: 'Google Sheets editor tabs are unavailable.',
      },
      ok: false,
      originalActiveSheetId,
      worksheets: [],
    };
  }

  const captured = new Map<string, SheetsEditorWorksheetLink>();
  const currentActiveSheetId = () => readGidFromLocation(location.href);

  const captureCurrentTab = (tab: HTMLElement) => {
    const title = normalizeTitle(tab.textContent ?? '');
    const gid = currentActiveSheetId();

    if (gid == null) {
      return false;
    }

    captured.set(title, {
      gid,
      isHidden: isHiddenWorksheetTab(tab),
      title,
      webViewLink: buildSheetWebViewLink(spreadsheetId, gid),
    });

    return true;
  };

  if (!captureCurrentTab(originalTab)) {
    return {
      error: {
        code: 'capture-failed',
        message: 'Could not read the active Google Sheets worksheet.',
      },
      ok: false,
      originalActiveSheetId,
      worksheets: [],
    };
  }

  for (const tab of tabs) {
    if (tab === originalTab) {
      continue;
    }

    const previousGid = currentActiveSheetId();
    tab.click();
    const changed = await waitForCondition(
      () => {
        const activeGid = currentActiveSheetId();
        return activeGid != null && activeGid !== previousGid;
      },
      2000,
    );

    if (!changed) {
      continue;
    }

    captureCurrentTab(tab);
  }

  originalTab.click();
  if (originalActiveSheetId != null) {
    await waitForCondition(
      () => currentActiveSheetId() === originalActiveSheetId,
      2000,
    );
  }

  return {
    error: null,
    ok: true,
    originalActiveSheetId,
    worksheets: Array.from(captured.values()),
  };
}

export function createSheetsEditorLinkCapture(dependencies: {
  scripting: SheetsEditorLinkCaptureScriptingApi;
  tabs: SheetsEditorLinkCaptureTabsApi;
}) {
  return async function capture(sourceUrl: string) {
    const tabs = await dependencies.tabs.query({ url: sourceUrl });
    const targetTab = tabs.find((tab) => typeof tab.id === 'number');

    if (!targetTab?.id) {
      return null;
    }

    const results = await dependencies.scripting.executeScript({
      func: captureSheetsWorksheetLinksFromEditor,
      target: { tabId: targetTab.id },
    });

    return results[0]?.result ?? null;
  };
}
